from __future__ import annotations

from collections.abc import Generator
from typing import TYPE_CHECKING, Any

from sqlalchemy import inspect, text
from sqlmodel import Session, SQLModel, create_engine

from app.core.config import settings

if TYPE_CHECKING:
    from sqlalchemy import Engine

_engine: Engine | None = None

_COLUMN_MIGRATIONS: dict[str, list[tuple[str, str]]] = {
    "users": [
        ("created_at", "TIMESTAMP"),
    ],
    "books": [
        ("current_page", "INTEGER NOT NULL DEFAULT 0"),
        ("toc_json", "TEXT"),
        ("last_read_at", "TIMESTAMP"),
        ("source_slug", "TEXT"),
    ],
}


def _normalize_database_url(url: str) -> str:
    """Normalize legacy postgres:// URL prefix to postgresql:// for SQLAlchemy."""
    if url.startswith("postgres://"):
        return "postgresql://" + url.removeprefix("postgres://")
    return url


def get_engine() -> Engine:
    """Return (and lazily create) the SQLAlchemy engine."""
    global _engine
    if _engine is None:
        if not settings.DATABASE_URL:
            raise RuntimeError(
                "DATABASE_URL is not configured. "
                "Set it to a SQLite or PostgreSQL DSN, e.g. "
                "sqlite:///./huiyi.db or postgresql+psycopg2://user:pass@host/db"
            )
        url = _normalize_database_url(settings.DATABASE_URL)
        connect_args: dict[str, Any] = (
            {"check_same_thread": False} if url.startswith("sqlite") else {}
        )
        _engine = create_engine(url, echo=False, connect_args=connect_args)
    return _engine


def __getattr__(name: str) -> Any:
    """Lazy module-level ``engine`` attribute for backwards compatibility."""
    if name == "engine":
        return get_engine()
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")


def _migrate_missing_columns(engine: Engine) -> None:
    """Idempotently add newly introduced columns on existing SQLite/PostgreSQL DBs."""
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())

    with engine.begin() as conn:
        for table_name, columns in _COLUMN_MIGRATIONS.items():
            if table_name not in existing_tables:
                continue
            existing_cols = {col["name"] for col in inspector.get_columns(table_name)}
            added_created_at = False
            for col_name, col_type in columns:
                if col_name not in existing_cols:
                    conn.execute(
                        text(
                            f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_type}"
                        )
                    )
                    if table_name == "users" and col_name == "created_at":
                        added_created_at = True
            if added_created_at:
                conn.execute(
                    text(
                        "UPDATE users SET created_at = CURRENT_TIMESTAMP "
                        "WHERE created_at IS NULL"
                    )
                )


def create_db_and_tables() -> None:
    # Ensure all unified SQLModel table definitions are registered on metadata.
    import app.models.models  # noqa: F401

    engine = get_engine()
    SQLModel.metadata.create_all(engine)
    _migrate_missing_columns(engine)


def get_session() -> Generator[Session, None, None]:
    with Session(get_engine()) as session:
        yield session
