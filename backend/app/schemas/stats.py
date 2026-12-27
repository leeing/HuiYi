from __future__ import annotations

import re
from datetime import date

from pydantic import BaseModel, Field, field_validator

_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


class ReadingActivityRequest(BaseModel):
    user_id: str
    book_id: str
    duration_seconds: int = 0
    pages_read: int = 0
    read_date: str | None = None

    @field_validator("read_date")
    @classmethod
    def validate_read_date(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not _DATE_RE.match(value):
            raise ValueError("read_date must be in YYYY-MM-DD format")
        try:
            date.fromisoformat(value)
        except ValueError as exc:
            raise ValueError(f"Invalid calendar date: {value}") from exc
        return value


class ReadingActivityResponse(BaseModel):
    success: bool = True
    read_date: str
    duration_seconds: int
    pages_read: int


class CalendarBookRef(BaseModel):
    book_id: str
    title: str


class CalendarDay(BaseModel):
    date: str
    duration_seconds: int
    pages_read: int
    books: list[CalendarBookRef] = Field(default_factory=list)


class RecentBookRef(BaseModel):
    id: str
    title: str
    author: str
    progress: int
    last_read_at: str | None = None


class StatsResponse(BaseModel):
    total_books: int
    finished_books: int
    reading_books: int
    unread_books: int
    total_highlights: int
    total_chat_sessions: int
    total_reading_seconds: int
    total_reading_minutes: int
    total_pages_read: int
    current_streak_days: int
    longest_streak_days: int
    active_days: int
    calendar: list[CalendarDay] = Field(default_factory=list)
    recent_books: list[RecentBookRef] = Field(default_factory=list)
