from __future__ import annotations

from pydantic import BaseModel, field_validator

VALID_HIGHLIGHT_COLORS: frozenset[str] = frozenset({"amber", "sage", "rose", "indigo"})


class HighlightOut(BaseModel):
    id: str
    user_id: str
    book_id: str
    book_title: str
    book_author: str
    selected_text: str
    note: str
    color: str
    page_index: int
    start_offset: int
    end_offset: int
    chapter_title: str
    created_at: str
    updated_at: str


class HighlightListResponse(BaseModel):
    highlights: list[HighlightOut]


class HighlightCreateRequest(BaseModel):
    user_id: str
    book_id: str
    selected_text: str
    note: str = ""
    color: str = "amber"
    page_index: int = 0
    start_offset: int = 0
    end_offset: int = 0
    chapter_title: str = ""

    @field_validator("selected_text")
    @classmethod
    def validate_selected_text(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("selected_text must not be empty")
        return value

    @field_validator("color")
    @classmethod
    def validate_color(cls, value: str) -> str:
        if value not in VALID_HIGHLIGHT_COLORS:
            allowed = ", ".join(sorted(VALID_HIGHLIGHT_COLORS))
            raise ValueError(f"color must be one of: {allowed}")
        return value


class HighlightUpdateRequest(BaseModel):
    note: str | None = None
    color: str | None = None

    @field_validator("color")
    @classmethod
    def validate_color(cls, value: str | None) -> str | None:
        if value is not None and value not in VALID_HIGHLIGHT_COLORS:
            allowed = ", ".join(sorted(VALID_HIGHLIGHT_COLORS))
            raise ValueError(f"color must be one of: {allowed}")
        return value


class BookmarkOut(BaseModel):
    id: str
    user_id: str
    book_id: str
    page_index: int
    chapter_title: str
    excerpt: str
    created_at: str


class BookmarkListResponse(BaseModel):
    bookmarks: list[BookmarkOut]


class BookmarkCreateRequest(BaseModel):
    user_id: str
    book_id: str
    page_index: int
    chapter_title: str = ""
    excerpt: str = ""
