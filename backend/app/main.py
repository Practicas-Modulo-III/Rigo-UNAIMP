from contextlib import asynccontextmanager
from pathlib import Path

import asyncio
import logging
import uuid
from datetime import datetime, timedelta
from logging.handlers import RotatingFileHandler

from alembic import command
from alembic.config import Config
import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import delete, select
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import get_settings
from app.database import SessionLocal
from app.models import QueryLog, RAGFeedback, User, seed_database
from app.routers import auth, categories, chat, croquis, documents, feedback, inventory, system
from app.security import rate_limiter
from app.services.embeddings_factory import EMBEDDING_DIMENSIONS

settings = get_settings()
logger = logging.getLogger(__name__)


def configure_app_file_logging() -> None:
    """Keep application diagnostics across terminal and container restarts."""
    log_path = (Path(settings.STORAGE_DIRECTORY) / "logs" / "rigo.log").resolve()
    try:
        log_path.parent.mkdir(parents=True, exist_ok=True)
        app_logger = logging.getLogger("app")
        if not any(
            isinstance(handler, RotatingFileHandler)
            and Path(handler.baseFilename).resolve() == log_path
            for handler in app_logger.handlers
        ):
            handler = RotatingFileHandler(
                log_path,
                maxBytes=10 * 1024 * 1024,
                backupCount=5,
                encoding="utf-8",
            )
            handler.setLevel(logging.INFO)
            handler.setFormatter(logging.Formatter(
                "%(asctime)s %(levelname)s %(name)s %(message)s"
            ))
            app_logger.addHandler(handler)
        app_logger.setLevel(logging.INFO)
    except OSError:
        # Logging to stdout remains available if the configured storage is read-only.
        logger.exception("RIGO could not configure its rotating application log")


configure_app_file_logging()


def validate_auth_secrets(require_bootstrap_password: bool = True) -> None:
    secret = settings.JWT_SECRET_KEY
    if len(secret.encode("utf-8")) < 32 or secret.startswith("changeme") or secret.startswith("9fc84c70ba40"):
        raise RuntimeError("Configure a unique JWT_SECRET_KEY of at least 32 bytes before starting RIGO.")
    if not require_bootstrap_password:
        return
    if not settings.ADMIN_USERNAME.strip() or len(settings.ADMIN_USERNAME) > 80:
        raise RuntimeError("Configure a valid ADMIN_USERNAME before creating the first administrator.")
    password = settings.ADMIN_PASSWORD
    if (
        len(password) < 12
        or len(password.encode("utf-8")) > 72
        or password.casefold() in {"1234", "admin", "password", "changeme"}
        or password.casefold().startswith("changeme")
    ):
        raise RuntimeError("Configure an ADMIN_PASSWORD with at least 12 characters before starting RIGO.")


def purge_expired_records() -> None:
    now = datetime.utcnow()
    session = SessionLocal()
    try:
        session.execute(delete(QueryLog).where(QueryLog.created_at < now - timedelta(days=90)))
        session.execute(delete(RAGFeedback).where(RAGFeedback.created_at < now - timedelta(days=180)))
        session.commit()
    finally:
        session.close()


def run_migrations(database_url: str | None = None) -> None:
    """Bring fresh and existing databases to the latest Alembic revision before serving."""
    config = Config(str(Path(__file__).resolve().parent.parent / "alembic.ini"))
    # Alembic's config parser treats percent signs as interpolation markers.
    config.set_main_option("sqlalchemy.url", (database_url or settings.DATABASE_URL).replace("%", "%%"))
    command.upgrade(config, "head")


async def maintenance_loop() -> None:
    minute = 0
    while True:
        await asyncio.sleep(60)
        rate_limiter.cleanup_expired()
        minute += 1
        if minute % (24 * 60) == 0:
            try:
                purge_expired_records()
            except Exception:
                logger.exception("RIGO retention cleanup failed")


async def probe_ollama() -> dict[str, object]:
    """Status probe only: failed local inference must not hide /health."""
    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            response = await client.get(f"{settings.OLLAMA_BASE_URL}/api/tags")
            response.raise_for_status()
        return {"available": True, "detail": "Ollama responded"}
    except Exception as exc:
        return {"available": False, "detail": f"Ollama unavailable: {type(exc).__name__}"}


@asynccontextmanager
async def lifespan(app: FastAPI):
    # JWT signing is required on every boot. ADMIN_PASSWORD is only a bootstrap
    # credential, so an existing database must not depend on its stale env value.
    validate_auth_secrets(require_bootstrap_password=False)
    # New databases receive the complete model; the additive feedback column migration
    # below keeps existing SQLite volumes compatible without rewriting stored feedback.
    run_migrations()
    session = SessionLocal()
    try:
        has_admin = session.scalar(select(User.id).where(User.is_admin.is_(True)).limit(1)) is not None
        if not has_admin:
            validate_auth_secrets(require_bootstrap_password=True)
        seed_database(session, settings)
    finally:
        session.close()
    app.state.ollama_status = await probe_ollama()
    purge_expired_records()
    cleanup_task = asyncio.create_task(maintenance_loop())
    try:
        yield
    finally:
        cleanup_task.cancel()
        try:
            await cleanup_task
        except asyncio.CancelledError:
            pass


app = FastAPI(title="RIGO UNA v1", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=settings.allowed_origins_list, allow_credentials=False, allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def attach_request_id(request: Request, call_next):
    request_id = uuid.uuid4().hex
    request.state.request_id = request_id
    return await call_next(request)


for router in (auth.router, categories.router, chat.router, croquis.router, documents.router, inventory.router, feedback.router, system.router):
    app.include_router(router)


@app.get("/health")
async def health() -> dict[str, object]:
    return {
        "status": "ok",
        "mode": "cloud" if settings.MODO_DEMO_CLOUD else "on-premise",
        "llm_provider": settings.llm_provider,
        "groq_model": settings.GROQ_MODEL,
        "ollama_chat_model": settings.OLLAMA_CHAT_MODEL,
        "ollama_embed_model": settings.OLLAMA_EMBED_MODEL,
        "ollama_status": getattr(app.state, "ollama_status", {"available": False, "detail": "not probed"}),
        "embed_dimensions": EMBEDDING_DIMENSIONS,
        "vector_provider": settings.vector_provider,
        "cloud_fallback": "ollama" if settings.MODO_DEMO_CLOUD else "not-applicable",
    }


class SPAStaticFiles(StaticFiles):
    """Falls back to index.html for client-side routes (/kiosk, /login, /admin)
    so a hard reload / direct link doesn't 404 — react-router owns those paths,
    not the filesystem. Real missing assets (a dotted filename, e.g. favicon.ico)
    still 404 normally."""

    async def get_response(self, path: str, scope):
        try:
            return await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            is_api = path == "api" or path.startswith("api/")
            is_asset = "." in path.rsplit("/", 1)[-1]
            if exc.status_code == 404 and not is_api and not is_asset:
                return await super().get_response("index.html", scope)
            raise


# Serve locally managed PDFs before the SPA fallback so /storage/pdf/... returns the file.
pdf_storage = Path(settings.STORAGE_DIRECTORY).resolve() / "pdf"
pdf_storage.mkdir(parents=True, exist_ok=True)
app.mount("/storage/pdf", StaticFiles(directory=str(pdf_storage)), name="pdf-storage")

# Single-port deployment: serve frontend dist at / (5670)
frontend_dist = Path(__file__).resolve().parents[1] / "frontend" / "dist"
if frontend_dist.exists():
    app.mount("/", SPAStaticFiles(directory=str(frontend_dist), html=True), name="frontend")
