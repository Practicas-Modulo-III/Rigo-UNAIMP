import unittest
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import Settings
from app.database import Base, get_session
from app.main import app, run_migrations
from app.models import Book, IngestionLog, RAGFeedback, User, get_password_hash, seed_database
from app.routers import chat
from app.security import chat_concurrency_limiter, rate_limiter
from app.services.ingestion import _delete_stale_catalog_vectors
from app.services.llm_factory import DualModeLLM


class FakeCollection:
    def __init__(self, ids: list[str]) -> None:
        self.ids = ids
        self.deleted: list[str] = []

    def get(self, *, where: dict, include: list[str]) -> dict:
        self.where = where
        return {"ids": self.ids}

    def delete(self, *, ids: list[str]) -> None:
        self.deleted.extend(ids)


class ScriptedStream:
    def __init__(self, chunks: list[str], error: Exception | None = None) -> None:
        self.chunks = chunks
        self.error = error
        self.calls = 0

    async def stream_generate(self, prompt: str):
        self.calls += 1
        for chunk in self.chunks:
            yield chunk
        if self.error:
            raise self.error


class AdminBootstrapTests(unittest.TestCase):
    def test_existing_renamed_admin_does_not_create_bootstrap_account(self) -> None:
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        settings = Settings(
            _env_file=None,
            ADMIN_USERNAME="old-bootstrap-name",
            ADMIN_PASSWORD="a-strong-bootstrap-password",
        )
        with Session(engine) as session:
            session.add(User(username="renamed-in-panel", password_hash="test-hash", is_admin=True))
            session.commit()

            seed_database(session, settings)

            admins = session.scalars(select(User).where(User.is_admin.is_(True))).all()
            self.assertEqual(["renamed-in-panel"], [admin.username for admin in admins])
        engine.dispose()

    def test_bootstrap_name_collision_does_not_promote_regular_user(self) -> None:
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        settings = Settings(
            _env_file=None,
            ADMIN_USERNAME="existing-user",
            ADMIN_PASSWORD="a-strong-bootstrap-password",
        )
        with Session(engine) as session:
            session.add(User(username="existing-user", password_hash="test-hash", is_admin=False))
            session.commit()

            with self.assertRaisesRegex(RuntimeError, "non-admin user"):
                seed_database(session, settings)

            account = session.scalar(select(User).where(User.username == "existing-user"))
            self.assertFalse(account.is_admin)
        engine.dispose()


class IngestionReplacementTests(unittest.TestCase):
    def test_cleanup_keeps_new_version_and_removes_only_stale_catalog_vectors(self) -> None:
        collection = FakeCollection([
            "BOOK_v4_p1_s0",
            "BOOK_v3_p1_s0",
            "BOOK_v3_p2_s0",
        ])

        _delete_stale_catalog_vectors(collection, "BOOK", {"BOOK_v4_p1_s0"})

        self.assertEqual(["BOOK_v3_p1_s0", "BOOK_v3_p2_s0"], collection.deleted)
        self.assertEqual({"catalog_code": "BOOK"}, collection.where)


class MigrationTests(unittest.TestCase):
    def test_migrations_create_a_fresh_schema_at_head(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "fresh.db"

            run_migrations(f"sqlite:///{database_path.as_posix()}")

            engine = create_engine(f"sqlite:///{database_path.as_posix()}")
            inspector = inspect(engine)
            self.assertIn("books", inspector.get_table_names())
            self.assertIn("alembic_version", inspector.get_table_names())
            self.assertIn("source_codes", {column["name"] for column in inspector.get_columns("rag_feedback")})
            engine.dispose()

    def test_migrations_upgrade_legacy_feedback_schema_and_keep_rows(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "legacy.db"
            url = f"sqlite:///{database_path.as_posix()}"
            engine = create_engine(url)
            Base.metadata.create_all(engine)
            with Session(engine) as session:
                session.add(RAGFeedback(message_id="legacy-message", rating=-1, comment="kept"))
                session.commit()
            with engine.begin() as connection:
                connection.exec_driver_sql("ALTER TABLE rag_feedback DROP COLUMN source_codes")
            engine.dispose()

            run_migrations(url)

            migrated_engine = create_engine(url)
            with Session(migrated_engine) as session:
                feedback = session.scalar(select(RAGFeedback).where(RAGFeedback.message_id == "legacy-message"))
                self.assertEqual(-1, feedback.rating)
                self.assertEqual("kept", feedback.comment)
                self.assertEqual("[]", feedback.source_codes)
            migrated_engine.dispose()


class StreamingFallbackTests(unittest.IsolatedAsyncioTestCase):
    async def test_falls_back_when_cloud_fails_before_first_token(self) -> None:
        llm = DualModeLLM(SimpleNamespace(MODO_DEMO_CLOUD=True))
        llm.cloud = ScriptedStream([], RuntimeError("cloud unavailable"))
        llm.local = ScriptedStream(["respuesta local"])

        result = [chunk async for chunk in llm.stream_generate("prompt")]

        self.assertEqual(["respuesta local"], result)
        self.assertEqual(1, llm.local.calls)

    async def test_does_not_append_local_answer_after_cloud_started(self) -> None:
        llm = DualModeLLM(SimpleNamespace(MODO_DEMO_CLOUD=True))
        llm.cloud = ScriptedStream(["fragmento cloud"], RuntimeError("cloud interrupted"))
        llm.local = ScriptedStream(["respuesta local"])

        received: list[str] = []
        with self.assertRaisesRegex(RuntimeError, "cloud interrupted"):
            async for chunk in llm.stream_generate("prompt"):
                received.append(chunk)

        self.assertEqual(["fragmento cloud"], received)
        self.assertEqual(0, llm.local.calls)


class ApiFlowTests(unittest.TestCase):
    """Exercise API flows against an isolated SQLite database, without Ollama or Chroma."""

    def setUp(self) -> None:
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.sessions = sessionmaker(bind=self.engine, autoflush=False, autocommit=False)

        def override_get_session():
            session = self.sessions()
            try:
                yield session
            finally:
                session.close()

        app.dependency_overrides[get_session] = override_get_session
        rate_limiter._events.clear()
        chat_concurrency_limiter.active_by_ip.clear()
        chat_concurrency_limiter.active_total = 0
        self.client = TestClient(app)
        self.admin_password = "strong-test-admin-password"
        with self.sessions() as session:
            session.add(User(
                username="test-admin",
                password_hash=get_password_hash(self.admin_password),
                is_admin=True,
            ))
            session.commit()

    def tearDown(self) -> None:
        self.client.close()
        app.dependency_overrides.pop(get_session, None)
        rate_limiter._events.clear()
        chat_concurrency_limiter.active_by_ip.clear()
        chat_concurrency_limiter.active_total = 0
        self.engine.dispose()

    def login(self) -> str:
        response = self.client.post("/api/auth/login", json={
            "username": "test-admin",
            "password": self.admin_password,
        })
        self.assertEqual(200, response.status_code, response.text)
        return response.json()["access_token"]

    def test_login_returns_token_and_me_accepts_it(self) -> None:
        token = self.login()

        response = self.client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})

        self.assertEqual(200, response.status_code)
        self.assertEqual({"id": 1, "username": "test-admin", "role": "admin"}, response.json())

    def test_login_failure_limit_blocks_sixth_attempt(self) -> None:
        for _ in range(5):
            response = self.client.post("/api/auth/login", json={
                "username": "test-admin",
                "password": "incorrect-password",
            })
            self.assertEqual(401, response.status_code)

        response = self.client.post("/api/auth/login", json={
            "username": "test-admin",
            "password": self.admin_password,
        })

        self.assertEqual(429, response.status_code)
        self.assertIn("Retry-After", response.headers)

    def test_chat_rate_limit_blocks_twenty_first_request(self) -> None:
        with patch.object(chat, "retrieve_context", new=AsyncMock(return_value=[])), \
             patch.object(chat, "log_query"):
            for _ in range(20):
                response = self.client.post("/api/chat/stream", json={"question": "libros"})
                self.assertEqual(200, response.status_code)

            response = self.client.post("/api/chat/stream", json={"question": "libros"})

        self.assertEqual(429, response.status_code)
        self.assertIn("Retry-After", response.headers)

    def test_chat_returns_safe_error_when_chroma_retrieval_fails(self) -> None:
        with self.assertLogs("app.routers.chat", level="ERROR") as captured:
            with patch.object(chat, "retrieve_context", new=AsyncMock(side_effect=RuntimeError("Chroma offline"))), \
                 patch.object(chat, "log_query"):
                response = self.client.post(
                    "/api/chat/stream",
                    json={"question": "libros de pintura"},
                    headers={"X-Request-ID": "client-supplied-id"},
                )

        self.assertEqual(200, response.status_code)
        self.assertIn('"message": "No se pudo consultar el catálogo. Intenta de nuevo."', response.text)
        self.assertNotIn("Chroma offline", response.text)
        self.assertIn('"status": "error"', response.text)
        self.assertNotIn("X-Request-ID", response.headers)
        self.assertNotIn("request_id", response.text)
        self.assertRegex("\n".join(captured.output), r"request_id=[0-9a-f]{32}")

    def test_chat_returns_safe_error_when_ollama_generation_fails(self) -> None:
        book = SimpleNamespace(
            catalog_code="P-001", title="Pintura", author="Autora", category="Arte", year=2020,
            pasillo=1, estante="A", location_tag="T-1", summary="", status="available",
            quantity=1, pdf_url=None,
        )
        result = [{
            "book": book,
            "metadata": {"catalog_code": "P-001", "title": "Pintura", "page": 1},
            "document": "Contenido del libro",
            "distance": 0.1,
        }]

        class FailedLLM:
            async def stream_generate(self, prompt: str):
                raise RuntimeError("Ollama unavailable")
                yield prompt

        with self.assertLogs("app.routers.chat", level="ERROR") as captured:
            with patch.object(chat, "retrieve_context", new=AsyncMock(return_value=result)), \
                 patch.object(chat, "get_llm", return_value=FailedLLM()), \
                 patch.object(chat, "log_query"):
                response = self.client.post("/api/chat/stream", json={"question": "libros de pintura"})

        self.assertEqual(200, response.status_code)
        self.assertIn('"message": "No pude completar la respuesta. Intenta de nuevo."', response.text)
        self.assertNotIn("Ollama unavailable", response.text)
        self.assertIn('"status": "error"', response.text)
        self.assertNotIn("X-Request-ID", response.headers)
        self.assertNotIn("request_id", response.text)
        self.assertRegex("\n".join(captured.output), r"request_id=[0-9a-f]{32}")

    def test_feedback_submission_is_visible_in_admin_summary(self) -> None:
        response = self.client.post("/api/feedback/", json={
            "message_id": "message-1",
            "rating": 1,
            "source_codes": ["P-001", "P-001", "P-002"],
            "comment": "Respuesta útil",
        })

        self.assertEqual(201, response.status_code, response.text)
        self.assertEqual(["P-001", "P-002"], response.json()["source_codes"])
        self.assertEqual(403, self.client.get("/api/feedback/summary").status_code)

        summary = self.client.get(
            "/api/feedback/summary",
            headers={"Authorization": f"Bearer {self.login()}"},
        )

        self.assertEqual(200, summary.status_code)
        self.assertEqual({"total": 1, "positive": 1, "neutral": 0, "negative": 0}, {
            key: summary.json()[key] for key in ("total", "positive", "neutral", "negative")
        })
        self.assertEqual(["P-001", "P-002"], summary.json()["recent"][0]["source_codes"])

    def test_feedback_rate_limit_blocks_sixth_submission(self) -> None:
        payload = {"message_id": "message-1", "rating": 1}
        for _ in range(5):
            response = self.client.post("/api/feedback/", json=payload)
            self.assertEqual(201, response.status_code)

        response = self.client.post("/api/feedback/", json=payload)

        self.assertEqual(429, response.status_code)
        self.assertIn("Retry-After", response.headers)

    def test_physical_book_ingestion_reaches_metadata_only_and_indexes_placeholder(self) -> None:
        class FakeCollection:
            def __init__(self):
                self.upsert_call = None

            def upsert(self, **kwargs):
                self.upsert_call = kwargs

            def get(self, *, where, include):
                return {"ids": [], "metadatas": []}

            def delete(self, *, ids):
                raise AssertionError("No stale vectors should exist in this test")

        collection = FakeCollection()

        class FakeEmbeddings:
            async def embed(self, text: str):
                return [0.0] * 768

        token = self.login()
        with patch("app.services.ingestion.SessionLocal", self.sessions), \
             patch("app.services.ingestion.chromadb.PersistentClient") as persistent_client, \
             patch("app.services.ingestion.get_embeddings", return_value=FakeEmbeddings()):
            persistent_client.return_value.get_or_create_collection.return_value = collection
            response = self.client.post(
                "/api/documents/upload",
                headers={"Authorization": f"Bearer {token}"},
                data={
                    "book_id": "PHYS-001", "title": "Técnicas de dibujo", "author": "Autora",
                    "category": "Arte", "year": "2020", "pasillo": "1", "estante": "A",
                    "tag_code": "T-1", "quantity": "1", "rights_status": "institutional",
                },
            )

        self.assertEqual(202, response.status_code, response.text)
        self.assertEqual("queued", response.json()["status"])
        self.assertIsNotNone(collection.upsert_call)
        self.assertEqual(["PHYS-001_v1_metadata"], collection.upsert_call["ids"])
        with self.sessions() as session:
            book = session.scalar(select(Book).where(Book.catalog_code == "PHYS-001"))
            log = session.get(IngestionLog, response.json()["log_id"])
            self.assertIsNotNone(book)
            self.assertEqual("metadata_only", log.status)
        logs = self.client.get("/api/documents/logs", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(200, logs.status_code)
        self.assertEqual("metadata_only", logs.json()["logs"][0]["status"])


if __name__ == "__main__":
    unittest.main()
