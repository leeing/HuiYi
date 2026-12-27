import uuid
from datetime import UTC, datetime

from sqlmodel import Field, SQLModel


def _new_uuid() -> str:
    return str(uuid.uuid4())


def _utc_now() -> datetime:
    return datetime.now(UTC)


class User(SQLModel, table=True):
    __tablename__ = "users"

    id: str = Field(default_factory=_new_uuid, primary_key=True)
    username: str = Field(unique=True, index=True)
    password_hash: str
    avatar: str = Field(default="default_avatar_1.svg")
    signature: str = Field(default="懂书也懂你")
    current_book_id: str | None = Field(default=None)
    created_at: datetime = Field(default_factory=_utc_now)


class Book(SQLModel, table=True):
    __tablename__ = "books"

    id: str = Field(default_factory=_new_uuid, primary_key=True)
    user_id: str = Field(index=True)
    title: str
    author: str = Field(default="Unknown")
    filepath: str
    progress: int = Field(default=0)
    added_at: datetime = Field(default_factory=_utc_now)
    file_type: str = Field(default="txt")
    file_size: int = Field(default=0)
    metadata_json: str | None = Field(default=None)
    content_cached: str | None = Field(default=None)
    current_page: int = Field(default=0)
    toc_json: str | None = Field(default=None)
    last_read_at: datetime | None = Field(default=None)
    source_slug: str | None = Field(default=None)


class Highlight(SQLModel, table=True):
    __tablename__ = "highlights"

    id: str = Field(default_factory=_new_uuid, primary_key=True)
    user_id: str = Field(index=True)
    book_id: str = Field(index=True)
    selected_text: str
    note: str = Field(default="")
    color: str = Field(default="amber")
    page_index: int = Field(default=0)
    start_offset: int = Field(default=0)
    end_offset: int = Field(default=0)
    chapter_title: str = Field(default="")
    created_at: datetime = Field(default_factory=_utc_now)
    updated_at: datetime = Field(default_factory=_utc_now)


class Bookmark(SQLModel, table=True):
    __tablename__ = "bookmarks"

    id: str = Field(default_factory=_new_uuid, primary_key=True)
    user_id: str = Field(index=True)
    book_id: str = Field(index=True)
    page_index: int
    chapter_title: str = Field(default="")
    excerpt: str = Field(default="")
    created_at: datetime = Field(default_factory=_utc_now)


class UserLLMConfig(SQLModel, table=True):
    __tablename__ = "user_llm_configs"

    id: str = Field(default_factory=_new_uuid, primary_key=True)
    user_id: str = Field(unique=True, index=True)
    provider: str = Field(default="dashscope")
    base_url: str = Field(default="")
    api_key: str = Field(default="")
    model: str = Field(default="")
    persona: str = Field(default="warm_companion")
    custom_system_prompt: str = Field(default="")
    updated_at: datetime = Field(default_factory=_utc_now)


class ChatSession(SQLModel, table=True):
    __tablename__ = "chat_sessions"

    id: str = Field(default_factory=_new_uuid, primary_key=True)
    user_id: str = Field(index=True)
    book_id: str | None = Field(default=None, index=True)
    title: str = Field(default="新对话")
    created_at: datetime = Field(default_factory=_utc_now)
    updated_at: datetime = Field(default_factory=_utc_now)


class ChatMessage(SQLModel, table=True):
    __tablename__ = "chat_messages"

    id: str = Field(default_factory=_new_uuid, primary_key=True)
    session_id: str = Field(index=True)
    role: str
    content: str
    selected_text: str | None = Field(default=None)
    created_at: datetime = Field(default_factory=_utc_now)


class ReadingLog(SQLModel, table=True):
    __tablename__ = "reading_logs"

    id: str = Field(default_factory=_new_uuid, primary_key=True)
    user_id: str = Field(index=True)
    book_id: str = Field(index=True)
    read_date: str = Field(index=True)  # YYYY-MM-DD
    duration_seconds: int = Field(default=0)
    pages_read: int = Field(default=0)
    updated_at: datetime = Field(default_factory=_utc_now)
