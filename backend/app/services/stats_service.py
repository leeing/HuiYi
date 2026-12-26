from __future__ import annotations

import logging
from datetime import UTC, date, datetime, timedelta

from sqlmodel import Session, func, select

from app.models.models import Book, ChatSession, Highlight, ReadingLog, User
from app.schemas.stats import (
    CalendarBookRef,
    CalendarDay,
    ReadingActivityRequest,
    ReadingActivityResponse,
    RecentBookRef,
    StatsResponse,
)

logger = logging.getLogger("huiyi.stats")


def _to_utc_timestamp(dt: datetime | None) -> float:
    if dt is None:
        return 0.0
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC).timestamp()
    return dt.astimezone(UTC).timestamp()


def _parse_iso_date(value: str) -> date | None:
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def _compute_streaks(active_dates: set[date], today: date) -> tuple[int, int]:
    """Return (current_streak_days, longest_streak_days).

    A current streak stays alive if the user logged activity either today (UTC)
    or yesterday (UTC) so streaks do not reset before the day ends.
    """
    if not active_dates:
        return 0, 0

    sorted_dates = sorted(active_dates)
    longest = 1
    run = 1
    for idx in range(1, len(sorted_dates)):
        if sorted_dates[idx] == sorted_dates[idx - 1] + timedelta(days=1):
            run += 1
            if run > longest:
                longest = run
        else:
            run = 1

    if today in active_dates:
        cursor = today
    elif today - timedelta(days=1) in active_dates:
        cursor = today - timedelta(days=1)
    else:
        return 0, longest

    current = 0
    while cursor in active_dates:
        current += 1
        cursor -= timedelta(days=1)
    return current, longest


def record_reading_activity(
    req: ReadingActivityRequest, session: Session
) -> ReadingActivityResponse:
    user = session.get(User, req.user_id)
    if not user:
        raise LookupError(f"User not found: {req.user_id}")

    now = datetime.now(UTC)
    target_date = req.read_date if req.read_date is not None else now.date().isoformat()
    add_seconds = max(0, req.duration_seconds)
    add_pages = max(0, req.pages_read)

    log = session.exec(
        select(ReadingLog).where(
            ReadingLog.user_id == req.user_id,
            ReadingLog.book_id == req.book_id,
            ReadingLog.read_date == target_date,
        )
    ).first()
    if log is None:
        log = ReadingLog(
            user_id=req.user_id,
            book_id=req.book_id,
            read_date=target_date,
            duration_seconds=add_seconds,
            pages_read=add_pages,
            updated_at=now,
        )
    else:
        log.duration_seconds += add_seconds
        log.pages_read += add_pages
        log.updated_at = now
    session.add(log)

    book = session.get(Book, req.book_id)
    if book is not None and book.user_id == req.user_id:
        book.last_read_at = now
        session.add(book)

    session.commit()
    session.refresh(log)
    logger.info(
        "Recorded reading activity user_id=%s book_id=%s date=%s +%ss +%sp",
        req.user_id,
        req.book_id,
        log.read_date,
        add_seconds,
        add_pages,
    )
    return ReadingActivityResponse(
        success=True,
        read_date=log.read_date,
        duration_seconds=log.duration_seconds,
        pages_read=log.pages_read,
    )


def get_stats(user_id: str, session: Session, year: int | None = None) -> StatsResponse:
    user = session.get(User, user_id)
    if not user:
        raise LookupError(f"User not found: {user_id}")

    books = session.exec(select(Book).where(Book.user_id == user_id)).all()
    book_map = {b.id: b for b in books}

    total_books = len(books)
    finished_books = sum(1 for b in books if b.progress >= 100)
    reading_books = sum(1 for b in books if 0 < b.progress < 100)
    unread_books = sum(1 for b in books if b.progress == 0)

    total_highlights = int(
        session.exec(
            select(func.count())
            .select_from(Highlight)
            .where(Highlight.user_id == user_id)
        ).one()
    )
    total_chat_sessions = int(
        session.exec(
            select(func.count())
            .select_from(ChatSession)
            .where(ChatSession.user_id == user_id)
        ).one()
    )

    logs = session.exec(select(ReadingLog).where(ReadingLog.user_id == user_id)).all()

    total_reading_seconds = 0
    total_pages_read = 0
    active_dates: set[date] = set()
    year_prefix = f"{year}-" if year is not None else None
    calendar_buckets: dict[str, tuple[int, int, dict[str, str]]] = {}

    for log in logs:
        dur = max(0, log.duration_seconds)
        pages = max(0, log.pages_read)
        total_reading_seconds += dur
        total_pages_read += pages

        if dur <= 0 and pages <= 0:
            continue

        parsed_date = _parse_iso_date(log.read_date)
        if parsed_date is not None:
            active_dates.add(parsed_date)

        if year_prefix is not None and not log.read_date.startswith(year_prefix):
            continue

        prev_dur, prev_pages, book_refs = calendar_buckets.get(
            log.read_date, (0, 0, {})
        )
        book_title = (
            book_map[log.book_id].title if log.book_id in book_map else "已删除书籍"
        )
        book_refs[log.book_id] = book_title
        calendar_buckets[log.read_date] = (
            prev_dur + dur,
            prev_pages + pages,
            book_refs,
        )

    today = datetime.now(UTC).date()
    current_streak, longest_streak = _compute_streaks(active_dates, today)

    calendar = [
        CalendarDay(
            date=day_str,
            duration_seconds=dur,
            pages_read=pages,
            books=[
                CalendarBookRef(book_id=bid, title=title)
                for bid, title in book_refs.items()
            ],
        )
        for day_str, (dur, pages, book_refs) in sorted(calendar_buckets.items())
    ]

    recent_sorted = sorted(
        books,
        key=lambda b: (
            b.last_read_at is not None,
            _to_utc_timestamp(b.last_read_at),
            _to_utc_timestamp(b.added_at),
        ),
        reverse=True,
    )[:5]
    recent_books = [
        RecentBookRef(
            id=b.id,
            title=b.title,
            author=b.author,
            progress=b.progress,
            last_read_at=b.last_read_at.isoformat() if b.last_read_at else None,
        )
        for b in recent_sorted
    ]

    return StatsResponse(
        total_books=total_books,
        finished_books=finished_books,
        reading_books=reading_books,
        unread_books=unread_books,
        total_highlights=total_highlights,
        total_chat_sessions=total_chat_sessions,
        total_reading_seconds=total_reading_seconds,
        total_reading_minutes=round(total_reading_seconds / 60),
        total_pages_read=total_pages_read,
        current_streak_days=current_streak,
        longest_streak_days=longest_streak,
        active_days=len(calendar),
        calendar=calendar,
        recent_books=recent_books,
    )
