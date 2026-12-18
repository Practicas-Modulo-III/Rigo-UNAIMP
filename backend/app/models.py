from datetime import datetime

from passlib.context import CryptContext
from sqlalchemy import Boolean, DateTime, Integer, String, Text, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.config import Settings
from app.database import Base

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    return pwd_context.verify(plain_password, password_hash)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Book(Base):
    __tablename__ = "books"

    id: Mapped[int] = mapped_column(primary_key=True)
    catalog_code: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    title: Mapped[str] = mapped_column(String(300))
    author: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(100))
    year: Mapped[int] = mapped_column(Integer)
    pasillo: Mapped[int] = mapped_column(Integer)
    estante: Mapped[str] = mapped_column(String(100))
    location_tag: Mapped[str] = mapped_column(String(40))
    summary: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(30), default="available")
    pdf_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    rights_status: Mapped[str] = mapped_column(String(50), default="institutional")
    # pdf_filename is the managed local copy permitted by the rights status.
    pdf_filename: Mapped[str | None] = mapped_column(String(500), nullable=True)
    quantity: Mapped[int] = mapped_column(Integer, default=1)


class Category(Base):
    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, index=True)


class IngestionLog(Base):
    __tablename__ = "ingestion_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    filename: Mapped[str] = mapped_column(String(500))
    file_path: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    rights_status: Mapped[str] = mapped_column(String(40), default="free")
    payload: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="queued")
    detail: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class CroquisState(Base):
    __tablename__ = "croquis_state"

    id: Mapped[int] = mapped_column(primary_key=True, default=1)
    layout_json: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class QueryLog(Base):
    __tablename__ = "query_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    question: Mapped[str] = mapped_column(Text)
    category: Mapped[str | None] = mapped_column(String(100), nullable=True)
    response_ms: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)


class RAGFeedback(Base):
    __tablename__ = "rag_feedback"

    id: Mapped[int] = mapped_column(primary_key=True)
    message_id: Mapped[str] = mapped_column(String(100), index=True)
    rating: Mapped[int] = mapped_column(Integer)
    source_codes: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


# Categorías que ya estaban fijas en el frontend antes de que la tabla `categories` existiera —
# se siembran una vez para que el catálogo existente (que ya usa estos nombres) no quede huérfano.
DEFAULT_CATEGORIES = (
    "Talleres y Plástica", "Biografías", "Tesis", "Pintura Piurana",
    "Artesanías y Folclore", "Escultura", "Historia Regional", "Cerámica",
)


def seed_database(session: Session, settings: Settings) -> None:
    if session.scalar(select(Category.id).limit(1)) is None:
        for name in DEFAULT_CATEGORIES:
            session.add(Category(name=name))
        session.commit()

    # Environment credentials are only for first-time bootstrap. An administrator may
    # rename their account in the UI, so looking up only ADMIN_USERNAME could silently
    # create a second administrator on the next restart.
    existing_admin = session.scalar(select(User).where(User.is_admin.is_(True)).limit(1))
    if existing_admin is None:
        admin_user = session.scalar(select(User).where(User.username == settings.ADMIN_USERNAME))
        if admin_user is not None and not admin_user.is_admin:
            raise RuntimeError(
                "ADMIN_USERNAME is already assigned to a non-admin user; choose a different bootstrap name."
            )
        if admin_user is None:
            session.add(
                User(
                    username=settings.ADMIN_USERNAME,
                    password_hash=get_password_hash(settings.ADMIN_PASSWORD),
                    is_admin=True,
                )
            )
    # El catálogo arranca vacío a propósito: solo debe contener ejemplares que el personal
    # haya registrado desde el panel, con su ficha y ubicación reales.
    session.commit()
