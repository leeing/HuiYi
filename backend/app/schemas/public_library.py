from __future__ import annotations

from pydantic import BaseModel


class PublicBookItem(BaseModel):
    slug: str
    title: str
    author: str
    era: str
    category: str
    description: str
    word_count: int
    already_in_shelf: bool = False
    shelf_book_id: str | None = None


class PublicLibraryResponse(BaseModel):
    books: list[PublicBookItem]
    categories: list[str]


class AddPublicBookRequest(BaseModel):
    user_id: str


class AddPublicBookResponse(BaseModel):
    message: str
    book_id: str
    already_existed: bool
