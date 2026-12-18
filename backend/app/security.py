"""Small, process-local abuse controls for the single-worker pilot deployment."""

from __future__ import annotations

import ipaddress
import math
import asyncio
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status

from app.config import get_settings


class SlidingWindowLimiter:
    def __init__(self) -> None:
        self._events: dict[str, deque[float]] = defaultdict(deque)
        self._operations = 0

    def _sweep(self, now: float) -> None:
        # Login windows are the longest (15 minutes); discard all IP/account keys
        # periodically so random usernames cannot grow this process-local map forever.
        for key, events in list(self._events.items()):
            while events and now - events[0] >= 15 * 60:
                events.popleft()
            if not events:
                self._events.pop(key, None)

    def _tick(self, now: float) -> None:
        self._operations += 1
        if self._operations % 128 == 0:
            self._sweep(now)

    def _prune(self, key: str, now: float, window_seconds: int) -> deque[float]:
        events = self._events[key]
        while events and now - events[0] >= window_seconds:
            events.popleft()
        if not events:
            self._events.pop(key, None)
            return deque()
        return events

    def remaining(self, key: str, limit: int, window_seconds: int) -> int | None:
        now = time.monotonic()
        self._tick(now)
        events = self._prune(key, now, window_seconds)
        if len(events) < limit:
            return None
        return max(1, math.ceil(window_seconds - (now - events[0])))

    def record(self, key: str) -> None:
        now = time.monotonic()
        self._tick(now)
        self._events[key].append(now)

    def clear(self, key: str) -> None:
        self._events.pop(key, None)

    def cleanup_expired(self) -> None:
        self._sweep(time.monotonic())

    def consume(self, limits: list[tuple[str, int, int]]) -> int | None:
        now = time.monotonic()
        self._tick(now)
        longest_wait: int | None = None
        for key, limit, window_seconds in limits:
            events = self._prune(key, now, window_seconds)
            if len(events) >= limit:
                wait = max(1, math.ceil(window_seconds - (now - events[0])))
                longest_wait = max(longest_wait or 0, wait)
        if longest_wait is not None:
            return longest_wait
        for key, _, _ in limits:
            self._events[key].append(now)
        return None


rate_limiter = SlidingWindowLimiter()


class ChatConcurrencyLimiter:
    def __init__(self, global_limit: int = 4, per_ip_limit: int = 2) -> None:
        self.global_limit = global_limit
        self.per_ip_limit = per_ip_limit
        self.active_by_ip: dict[str, int] = defaultdict(int)
        self.active_total = 0
        self._lock = asyncio.Lock()

    async def acquire(self, address: str) -> bool:
        async with self._lock:
            if self.active_total >= self.global_limit or self.active_by_ip.get(address, 0) >= self.per_ip_limit:
                return False
            self.active_total += 1
            self.active_by_ip[address] += 1
            return True

    async def release(self, address: str) -> None:
        async with self._lock:
            self.active_total = max(0, self.active_total - 1)
            self.active_by_ip[address] = max(0, self.active_by_ip[address] - 1)
            if self.active_by_ip[address] == 0:
                self.active_by_ip.pop(address, None)


chat_concurrency_limiter = ChatConcurrencyLimiter()


def client_address(request: Request) -> str:
    """Trust forwarded client IP only when the immediate peer is a configured proxy."""
    peer = request.client.host if request.client else "unknown"
    try:
        peer_ip = ipaddress.ip_address(peer)
    except ValueError:
        return "unknown"

    settings = get_settings()
    trusted = []
    for value in settings.TRUSTED_PROXY_CIDRS.split(","):
        try:
            trusted.append(ipaddress.ip_network(value.strip(), strict=False))
        except ValueError:
            continue
    if not any(peer_ip in network for network in trusted):
        return str(peer_ip)

    forwarded = request.headers.get("x-forwarded-for", "").split(",")[:10]
    # Caddy appends the connecting client's address to X-Forwarded-For. Taking the
    # rightmost valid entry avoids trusting an attacker-supplied value at the left.
    for value in reversed(forwarded):
        try:
            return str(ipaddress.ip_address(value.strip()))
        except ValueError:
            continue
    return str(peer_ip)


def enforce_rate_limit(request: Request, route: str, limit: int, window_seconds: int) -> None:
    wait = rate_limiter.consume([
        (f"{route}:ip:{client_address(request)}", limit, window_seconds),
    ])
    if wait is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Demasiadas solicitudes. Intenta de nuevo más tarde.",
            headers={"Retry-After": str(wait)},
        )


def enforce_chat_rate_limit(request: Request) -> None:
    address = client_address(request)
    wait = rate_limiter.consume([
        (f"chat:ip:{address}", 20, 60),
        ("chat:global", 25, 60),
    ])
    if wait is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Se alcanzó el límite de consultas. Espera antes de volver a intentar.",
            headers={"Retry-After": str(wait)},
        )


def enforce_login_failure_limit(request: Request, username: str) -> tuple[str, str]:
    address = client_address(request)
    account_key = f"login:account:{username.strip().casefold()}"
    ip_key = f"login:ip:{address}"
    waits = [
        rate_limiter.remaining(ip_key, 10, 15 * 60),
        rate_limiter.remaining(account_key, 5, 15 * 60),
    ]
    wait = max((value for value in waits if value is not None), default=None)
    if wait is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Demasiados intentos de acceso. Espera antes de volver a intentar.",
            headers={"Retry-After": str(wait)},
        )
    return ip_key, account_key

