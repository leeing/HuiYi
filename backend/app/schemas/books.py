from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class TocItem(BaseModel):
    title: str
    char_offset: int
    level: int = 1


class BookOut(BaseModel):
    id: str
    title: str
    author: str
    progress: int
    file_type: str = "txt"
    file_size: int = 0
    current_page: int = 0
    last_read_at: str | None = None
    source_slug: str | None = None


class BookListResponse(BaseModel):
    books: list[BookOut]


class UploadRequest(BaseModel):
    user_id: str
    filename: str
    content: str  # Base64 encoded
    author: str = "Unknown"


class BookContentResponse(BaseModel):
    title: str
    author: str
    content: str
    file_type: str = "txt"
    toc: list[TocItem] = Field(default_factory=list)
    current_page: int = 0
    progress: int = 0


class BookMetadataResponse(BaseModel):
    book_id: str
    title: str
    author: str
    file_type: str
    file_size: int
    metadata: dict[str, Any] | None = None


class BookUpdateRequest(BaseModel):
    title: str | None = None
    author: str | None = None
