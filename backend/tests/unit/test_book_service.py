import base64
import json
from pathlib import Path

import pytest
from sqlalchemy import inspect, text
from sqlmodel import Session, SQLModel, create_engine

import app.db.session as db_session
from app.core.config import settings
from app.models.models import Book, User
from app.schemas.auth import RegisterRequest
from app.schemas.books import UploadRequest
from app.services.auth_service import register_user
from app.services.book_service import (
    get_book_content,
    get_books,
    get_download_info,
    remove_book,
    upload_book,
)


@pytest.fixture(name="session")
def session_fixture():
    engine = create_engine(
        "sqlite:///:memory:", connect_args={"check_same_thread": False}
    )
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


@pytest.fixture(name="user_id")
def user_id_fixture(session: Session) -> str:
    resp = register_user(
        RegisterRequest(username="reader", password="testpass"), session
    )
    return resp.user_id


def test_get_books_returns_default_books(session: Session, user_id: str) -> None:
    books = get_books(user_id, session)
    assert len(books.books) >= 1


def test_upload_book(session: Session, user_id: str, tmp_path: Path) -> None:
    content = "这是一本测试书籍的内容。"
    encoded = base64.b64encode(content.encode("utf-8")).decode()
    req = UploadRequest(
        user_id=user_id,
        filename="test.txt",
        content=encoded,
        author="测试作者",
    )
    result = upload_book(req, session, books_dir=tmp_path)
    assert result.get("book_id") != ""
    saved_files = list(tmp_path.iterdir())
    assert len(saved_files) == 1
    assert saved_files[0].read_text(encoding="utf-8") == content


def test_get_book_content(session: Session, user_id: str, tmp_path: Path) -> None:
    content = "第一章 开始\n测试内容"
    encoded = base64.b64encode(content.encode("utf-8")).decode()
    upload_result = upload_book(
        UploadRequest(user_id=user_id, filename="mybook.txt", content=encoded),
        session,
        books_dir=tmp_path,
    )
    book_id = upload_result["book_id"]
    result = get_book_content(book_id, session, books_dir=tmp_path)
    assert result.content == content
    assert [t.title for t in result.toc] == ["第一章 开始"]

    book = session.get(Book, book_id)
    assert book is not None
    assert book.toc_json is not None
    assert len(json.loads(book.toc_json)) == 1


def test_get_book_content_backfills_toc_and_file_size(
    session: Session, user_id: str, tmp_path: Path
) -> None:
    file_path = tmp_path / "legacy.txt"
    text_body = "序言\n内容正文\n第一章 风起\n故事开始。"
    file_path.write_text(text_body, encoding="utf-8")

    book = Book(
        user_id=user_id,
        title="旧书",
        author="作者",
        filepath="legacy.txt",
        file_type="txt",
        file_size=0,
        content_cached=text_body,
        toc_json=None,
    )
    session.add(book)
    session.commit()
    session.refresh(book)

    resp = get_book_content(book.id, session, books_dir=tmp_path)
    assert [t.title for t in resp.toc] == ["序言", "第一章 风起"]

    session.refresh(book)
    assert book.toc_json is not None
    assert book.file_size == file_path.stat().st_size


def test_public_book_path_resolution_and_safe_delete(
    session: Session,
    user_id: str,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    public_dir = tmp_path / "public_books"
    public_dir.mkdir()
    public_file = public_dir / "classic.txt"
    public_file.write_text("第一回 开卷\n经典内容。", encoding="utf-8")
    monkeypatch.setattr(settings, "PUBLIC_BOOKS_DIR", public_dir)

    books_dir = tmp_path / "books"
    books_dir.mkdir()

    book = Book(
        user_id=user_id,
        title="经典名著",
        author="古人",
        filepath="public/classic.txt",
        file_type="txt",
        file_size=0,
        source_slug="classic",
    )
    session.add(book)
    session.commit()
    session.refresh(book)

    listing = get_books(user_id, session, books_dir=books_dir)
    listed = next(b for b in listing.books if b.id == book.id)
    assert listed.file_size == public_file.stat().st_size
    assert listed.source_slug == "classic"

    content = get_book_content(book.id, session, books_dir=books_dir)
    assert "经典内容。" in content.content
    assert content.toc[0].title == "第一回 开卷"

    dl_path, dl_name, dl_mime = get_download_info(book.id, session, books_dir=books_dir)
    assert dl_path == public_file
    assert dl_name == "经典名著.txt"
    assert dl_mime == "text/plain"

    # Deleting a public book must NOT remove the file on disk.
    remove_book(book.id, session, books_dir=books_dir)
    assert public_file.exists()
    assert session.get(Book, book.id) is None


def test_remove_book_preserves_shared_file_and_deletes_unshared(
    session: Session, user_id: str, tmp_path: Path
) -> None:
    shared_file = tmp_path / "shared.txt"
    shared_file.write_text("共享内容", encoding="utf-8")

    other_user = User(username="other", password_hash="hashed")
    session.add(other_user)
    session.flush()

    b1 = Book(user_id=user_id, title="书1", filepath="shared.txt")
    b2 = Book(user_id=other_user.id, title="书2", filepath="shared.txt")
    session.add_all([b1, b2])
    session.commit()

    remove_book(b1.id, session, books_dir=tmp_path)
    assert shared_file.exists()

    remove_book(b2.id, session, books_dir=tmp_path)
    assert not shared_file.exists()


def test_normalize_database_url_and_idempotent_column_migration(
    tmp_path: Path,
) -> None:
    assert (
        db_session._normalize_database_url("postgres://u:p@host:5432/db")
        == "postgresql://u:p@host:5432/db"
    )
    assert (
        db_session._normalize_database_url("sqlite:///./huiyi.db")
        == "sqlite:///./huiyi.db"
    )

    legacy_db = tmp_path / "legacy.db"
    engine = create_engine(f"sqlite:///{legacy_db}")
    with engine.begin() as conn:
        conn.execute(
            text(
                "CREATE TABLE users ("
                "id VARCHAR PRIMARY KEY, username VARCHAR UNIQUE, "
                "password_hash VARCHAR, avatar VARCHAR, "
                "signature VARCHAR, current_book_id VARCHAR)"
            )
        )
        conn.execute(
            text(
                "INSERT INTO users (id, username, password_hash, avatar, signature) "
                "VALUES ('u1', 'olduser', 'h', 'a.svg', 'sig')"
            )
        )
        conn.execute(
            text(
                "CREATE TABLE books ("
                "id VARCHAR PRIMARY KEY, user_id VARCHAR, title VARCHAR, "
                "author VARCHAR, filepath VARCHAR, progress INTEGER)"
            )
        )

    # Run migration twice to confirm idempotency
    db_session._migrate_missing_columns(engine)
    db_session._migrate_missing_columns(engine)

    insp = inspect(engine)
    user_cols = {c["name"] for c in insp.get_columns("users")}
    book_cols = {c["name"] for c in insp.get_columns("books")}
    assert "created_at" in user_cols
    assert {"current_page", "toc_json", "last_read_at", "source_slug"} <= book_cols

    with engine.connect() as conn:
        created_at = conn.execute(
            text("SELECT created_at FROM users WHERE id = 'u1'")
        ).scalar()
    assert created_at is not None
