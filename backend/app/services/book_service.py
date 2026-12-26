from __future__ import annotations

import base64
import json
import logging
import uuid
from pathlib import Path
from typing import Any

from sqlmodel import Session, col, select

from app.core.config import settings
from app.models.models import Book
from app.schemas.books import (
    BookContentResponse,
    BookListResponse,
    BookMetadataResponse,
    BookOut,
    BookUpdateRequest,
    TocItem,
    UploadRequest,
)
from app.services.document_parser import DocumentParser

logger = logging.getLogger("huiyi.books")

SUPPORTED_EXTENSIONS = {".txt", ".pdf", ".epub", ".mobi"}


def _get_file_type(filename: str) -> str:
    """Determine file type from filename extension."""
    ext = Path(filename).suffix.lower()
    if ext in SUPPORTED_EXTENSIONS:
        return ext.lstrip(".")
    return "txt"


def _resolve_book_path(filepath: str, books_dir: Path | None = None) -> Path:
    """Resolve a book file path, mapping 'public/' entries to PUBLIC_BOOKS_DIR."""
    bdir = books_dir if books_dir is not None else settings.BOOKS_DIR
    if filepath.startswith("public/"):
        public_path = settings.PUBLIC_BOOKS_DIR / filepath.removeprefix("public/")
        if public_path.exists():
            return public_path
        fallback = bdir / filepath
        if fallback.exists():
            return fallback
        return public_path
    return bdir / filepath


def _parse_toc_json(toc_json: str | None) -> list[TocItem]:
    if not toc_json:
        return []
    try:
        raw = json.loads(toc_json)
        if not isinstance(raw, list):
            return []
        return [TocItem.model_validate(item) for item in raw]
    except (json.JSONDecodeError, ValueError, TypeError):
        return []


def get_books(
    user_id: str,
    session: Session,
    books_dir: Path | None = None,
) -> BookListResponse:
    books = session.exec(
        select(Book).where(Book.user_id == user_id).order_by(col(Book.added_at).desc())
    ).all()

    dirty = False
    for b in books:
        if b.file_size == 0:
            full_path = _resolve_book_path(b.filepath, books_dir)
            if full_path.exists():
                b.file_size = full_path.stat().st_size
                session.add(b)
                dirty = True
    if dirty:
        session.commit()

    return BookListResponse(
        books=[
            BookOut(
                id=b.id,
                title=b.title,
                author=b.author,
                progress=b.progress,
                file_type=b.file_type,
                file_size=b.file_size,
                current_page=b.current_page,
                last_read_at=b.last_read_at.isoformat() if b.last_read_at else None,
                source_slug=b.source_slug,
            )
            for b in books
        ]
    )


def get_book_content(
    book_id: str,
    session: Session,
    books_dir: Path | None = None,
) -> BookContentResponse:
    book = session.get(Book, book_id)
    if not book:
        raise LookupError(f"Book not found: {book_id}")

    full_path = _resolve_book_path(book.filepath, books_dir)

    # Return cached content if available
    if book.content_cached:
        dirty = False
        if not book.toc_json:
            toc_raw = DocumentParser.extract_toc(book.content_cached)
            book.toc_json = json.dumps(toc_raw, ensure_ascii=False)
            dirty = True
        if book.file_size == 0 and full_path.exists():
            book.file_size = full_path.stat().st_size
            dirty = True
        if dirty:
            session.add(book)
            session.commit()
        return BookContentResponse(
            title=book.title,
            author=book.author,
            content=book.content_cached,
            file_type=book.file_type,
            toc=_parse_toc_json(book.toc_json),
            current_page=book.current_page,
            progress=book.progress,
        )

    if not full_path.exists():
        raise OSError(f"Cannot read book file: {full_path}")

    try:
        content, toc_raw = DocumentParser.extract_text_and_toc(
            full_path, book.file_type
        )
        # Cache extracted content and TOC
        book.content_cached = content
        book.toc_json = json.dumps(toc_raw, ensure_ascii=False)
        if book.file_size == 0:
            book.file_size = full_path.stat().st_size
        session.add(book)
        session.commit()
    except OSError as exc:
        raise OSError(f"Cannot read book file: {full_path}") from exc

    return BookContentResponse(
        title=book.title,
        author=book.author,
        content=content,
        file_type=book.file_type,
        toc=[TocItem.model_validate(item) for item in toc_raw],
        current_page=book.current_page,
        progress=book.progress,
    )


def get_book_metadata(
    book_id: str,
    session: Session,
    books_dir: Path | None = None,
) -> BookMetadataResponse:
    book = session.get(Book, book_id)
    if not book:
        raise LookupError(f"Book not found: {book_id}")

    metadata = None
    if book.metadata_json:
        try:
            metadata = json.loads(book.metadata_json)
        except json.JSONDecodeError:
            logger.warning("Invalid metadata_json for book %s", book_id)

    return BookMetadataResponse(
        book_id=book.id,
        title=book.title,
        author=book.author,
        file_type=book.file_type,
        file_size=book.file_size,
        metadata=metadata,
    )


def upload_book(
    req: UploadRequest,
    session: Session,
    books_dir: Path | None = None,
) -> dict[str, str]:
    bdir = books_dir if books_dir is not None else settings.BOOKS_DIR
    bdir.mkdir(parents=True, exist_ok=True)

    raw_content = req.content
    if "," in raw_content:
        raw_content = raw_content.split(",", 1)[1]

    file_bytes = base64.b64decode(raw_content)
    safe_filename = f"{uuid.uuid4().hex}_{req.filename}"
    file_path = bdir / safe_filename
    file_path.write_bytes(file_bytes)

    file_type = _get_file_type(req.filename)
    file_size = len(file_bytes)

    # Extract metadata
    metadata: dict[str, Any] = {}
    try:
        metadata = DocumentParser.extract_metadata(file_path, file_type)
        # Override title/author from metadata if available
        title = metadata.get("title", "") or Path(req.filename).stem
        author = metadata.get("author", "") or req.author
    except Exception as exc:
        logger.warning("Metadata extraction failed for %s: %s", req.filename, exc)
        title = Path(req.filename).stem
        author = req.author

    book = Book(
        user_id=req.user_id,
        title=title,
        author=author,
        filepath=safe_filename,
        file_type=file_type,
        file_size=file_size,
        metadata_json=json.dumps(metadata, ensure_ascii=False) if metadata else None,
    )
    session.add(book)
    session.commit()
    session.refresh(book)

    logger.info(
        "Uploaded book title=%s user_id=%s file_type=%s", title, req.user_id, file_type
    )
    return {"message": "Upload successful", "book_id": book.id}


def update_book(
    book_id: str,
    req: BookUpdateRequest,
    session: Session,
) -> dict[str, str]:
    book = session.get(Book, book_id)
    if not book:
        raise LookupError(f"Book not found: {book_id}")

    if req.title is not None:
        book.title = req.title
    if req.author is not None:
        book.author = req.author

    session.add(book)
    session.commit()

    logger.info("Updated book %s: title=%s author=%s", book_id, book.title, book.author)
    return {"message": "Update successful"}


def remove_book(
    book_id: str,
    session: Session,
    books_dir: Path | None = None,
) -> dict[str, str]:
    book = session.get(Book, book_id)
    if not book:
        raise LookupError(f"Book not found: {book_id}")

    filepath = book.filepath
    if not filepath.startswith("public/"):
        shared = session.exec(
            select(Book).where(Book.filepath == filepath, Book.id != book_id)
        ).first()
        if shared is None:
            file_path = _resolve_book_path(filepath, books_dir)
            if file_path.exists():
                file_path.unlink()

    # Delete database record
    session.delete(book)
    session.commit()

    logger.info("Deleted book %s", book_id)
    return {"message": "Delete successful"}


def get_download_info(
    book_id: str,
    session: Session,
    books_dir: Path | None = None,
) -> tuple[Path, str, str]:
    """Get file path, filename, and media type for book download."""
    book = session.get(Book, book_id)
    if not book:
        raise LookupError(f"Book not found: {book_id}")

    file_path = _resolve_book_path(book.filepath, books_dir)

    if not file_path.exists():
        raise LookupError(f"File not found: {file_path}")

    media_type = {
        "txt": "text/plain",
        "pdf": "application/pdf",
        "epub": "application/epub+zip",
        "mobi": "application/x-mobipocket-ebook",
    }.get(book.file_type, "application/octet-stream")

    filename = f"{book.title}.{book.file_type}"
    return file_path, filename, media_type
