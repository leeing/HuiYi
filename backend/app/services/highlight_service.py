from __future__ import annotations

import logging
from datetime import UTC, datetime

from sqlmodel import Session, col, select

from app.models.models import Book, Bookmark, Highlight, User
from app.schemas.highlights import (
    BookmarkCreateRequest,
    BookmarkListResponse,
    BookmarkOut,
    HighlightCreateRequest,
    HighlightListResponse,
    HighlightOut,
    HighlightUpdateRequest,
)

logger = logging.getLogger("huiyi.highlights")


def _ensure_user_and_book(user_id: str, book_id: str, session: Session) -> Book:
    user = session.get(User, user_id)
    if not user:
        raise LookupError(f"User not found: {user_id}")
    book = session.get(Book, book_id)
    if not book or book.user_id != user_id:
        raise LookupError(f"Book not found: {book_id}")
    return book


def _to_highlight_out(highlight: Highlight, book: Book | None) -> HighlightOut:
    return HighlightOut(
        id=highlight.id,
        user_id=highlight.user_id,
        book_id=highlight.book_id,
        book_title=book.title if book else "未知书籍",
        book_author=book.author if book else "Unknown",
        selected_text=highlight.selected_text,
        note=highlight.note,
        color=highlight.color,
        page_index=highlight.page_index,
        start_offset=highlight.start_offset,
        end_offset=highlight.end_offset,
        chapter_title=highlight.chapter_title,
        created_at=highlight.created_at.isoformat(),
        updated_at=highlight.updated_at.isoformat(),
    )


def _to_bookmark_out(bookmark: Bookmark) -> BookmarkOut:
    return BookmarkOut(
        id=bookmark.id,
        user_id=bookmark.user_id,
        book_id=bookmark.book_id,
        page_index=bookmark.page_index,
        chapter_title=bookmark.chapter_title,
        excerpt=bookmark.excerpt,
        created_at=bookmark.created_at.isoformat(),
    )


def list_highlights(
    user_id: str,
    session: Session,
    book_id: str | None = None,
    color: str | None = None,
    q: str | None = None,
) -> HighlightListResponse:
    stmt = select(Highlight).where(Highlight.user_id == user_id)
    if book_id is not None:
        stmt = stmt.where(Highlight.book_id == book_id)
    if color is not None:
        stmt = stmt.where(Highlight.color == color)
    stmt = stmt.order_by(col(Highlight.updated_at).desc())

    rows = list(session.exec(stmt).all())
    book_ids = {row.book_id for row in rows}
    books_by_id: dict[str, Book] = {}
    if book_ids:
        books = session.exec(select(Book).where(col(Book.id).in_(book_ids))).all()
        books_by_id = {book.id: book for book in books}

    query = q.strip().lower() if q else ""
    items: list[HighlightOut] = []
    for row in rows:
        book = books_by_id.get(row.book_id)
        if query:
            book_title = book.title if book else ""
            haystack = (
                row.selected_text,
                row.note,
                row.chapter_title,
                book_title,
            )
            if not any(query in field.lower() for field in haystack):
                continue
        items.append(_to_highlight_out(row, book))

    return HighlightListResponse(highlights=items)


def create_highlight(
    req: HighlightCreateRequest,
    session: Session,
) -> HighlightOut:
    book = _ensure_user_and_book(req.user_id, req.book_id, session)
    now = datetime.now(UTC)
    highlight = Highlight(
        user_id=req.user_id,
        book_id=req.book_id,
        selected_text=req.selected_text,
        note=req.note,
        color=req.color,
        page_index=req.page_index,
        start_offset=req.start_offset,
        end_offset=req.end_offset,
        chapter_title=req.chapter_title,
        created_at=now,
        updated_at=now,
    )
    session.add(highlight)
    session.commit()
    session.refresh(highlight)
    logger.info(
        "Created highlight id=%s user_id=%s book_id=%s color=%s",
        highlight.id,
        highlight.user_id,
        highlight.book_id,
        highlight.color,
    )
    return _to_highlight_out(highlight, book)


def update_highlight(
    highlight_id: str,
    req: HighlightUpdateRequest,
    session: Session,
) -> HighlightOut:
    highlight = session.get(Highlight, highlight_id)
    if not highlight:
        raise LookupError(f"Highlight not found: {highlight_id}")

    if req.note is not None:
        highlight.note = req.note
    if req.color is not None:
        highlight.color = req.color
    highlight.updated_at = datetime.now(UTC)

    session.add(highlight)
    session.commit()
    session.refresh(highlight)
    book = session.get(Book, highlight.book_id)
    logger.info("Updated highlight id=%s", highlight.id)
    return _to_highlight_out(highlight, book)


def delete_highlight(highlight_id: str, session: Session) -> dict[str, str]:
    highlight = session.get(Highlight, highlight_id)
    if not highlight:
        raise LookupError(f"Highlight not found: {highlight_id}")

    session.delete(highlight)
    session.commit()
    logger.info("Deleted highlight id=%s", highlight_id)
    return {"message": "Delete successful"}


def export_highlights_markdown(
    user_id: str,
    session: Session,
    book_id: str | None = None,
) -> str:
    highlights = list_highlights(
        user_id=user_id,
        session=session,
        book_id=book_id,
    ).highlights

    lines: list[str] = ["# 慧阅读书笔记", ""]
    if not highlights:
        lines.append("暂无划线或笔记。")
        return "\n".join(lines) + "\n"

    grouped: dict[str, list[HighlightOut]] = {}
    for item in highlights:
        grouped.setdefault(item.book_id, []).append(item)

    for group_idx, group_items in enumerate(grouped.values()):
        if group_idx > 0:
            lines.append("")
        first = group_items[0]
        lines.append(f"## 《{first.book_title}》 — {first.book_author}")
        lines.append("")

        ordered = sorted(
            group_items,
            key=lambda h: (h.page_index, h.start_offset, h.created_at),
        )
        current_chapter: str | None = None
        for idx, item in enumerate(ordered):
            if item.chapter_title and item.chapter_title != current_chapter:
                lines.append(f"### {item.chapter_title}")
                lines.append("")
                current_chapter = item.chapter_title

            quote_lines = item.selected_text.splitlines() or [""]
            for qline in quote_lines:
                lines.append(f"> {qline}" if qline else ">")
            lines.append("")

            if item.note.strip():
                lines.append(f"**笔记**：{item.note}")
                lines.append("")

            date_label = item.created_at[:10]
            lines.append(f"*第 {item.page_index + 1} 页 · {date_label}*")
            if idx < len(ordered) - 1:
                lines.extend(["", "---", ""])

    return "\n".join(lines) + "\n"


def list_bookmarks(
    user_id: str,
    book_id: str,
    session: Session,
) -> BookmarkListResponse:
    rows = session.exec(
        select(Bookmark)
        .where(Bookmark.user_id == user_id, Bookmark.book_id == book_id)
        .order_by(col(Bookmark.page_index).asc())
    ).all()
    return BookmarkListResponse(bookmarks=[_to_bookmark_out(row) for row in rows])


def upsert_bookmark(
    req: BookmarkCreateRequest,
    session: Session,
) -> BookmarkOut:
    _ensure_user_and_book(req.user_id, req.book_id, session)

    existing = session.exec(
        select(Bookmark).where(
            Bookmark.user_id == req.user_id,
            Bookmark.book_id == req.book_id,
            Bookmark.page_index == req.page_index,
        )
    ).first()

    if existing is not None:
        existing.chapter_title = req.chapter_title
        existing.excerpt = req.excerpt
        bookmark = existing
    else:
        bookmark = Bookmark(
            user_id=req.user_id,
            book_id=req.book_id,
            page_index=req.page_index,
            chapter_title=req.chapter_title,
            excerpt=req.excerpt,
            created_at=datetime.now(UTC),
        )

    session.add(bookmark)
    session.commit()
    session.refresh(bookmark)
    logger.info(
        "Upserted bookmark id=%s user_id=%s book_id=%s page_index=%d",
        bookmark.id,
        bookmark.user_id,
        bookmark.book_id,
        bookmark.page_index,
    )
    return _to_bookmark_out(bookmark)


def delete_bookmark(bookmark_id: str, session: Session) -> dict[str, str]:
    bookmark = session.get(Bookmark, bookmark_id)
    if not bookmark:
        raise LookupError(f"Bookmark not found: {bookmark_id}")

    session.delete(bookmark)
    session.commit()
    logger.info("Deleted bookmark id=%s", bookmark_id)
    return {"message": "Delete successful"}
