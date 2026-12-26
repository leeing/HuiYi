from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

    PORT: int = 8000
    DASHSCOPE_API_KEY: str = ""
    DATABASE_URL: str = ""  # SQLite or PostgreSQL DSN, e.g. sqlite:///./huiyi.db or postgresql+psycopg2://...
    ENVIRONMENT: str = "development"
    CORS_ORIGINS: list[str] = []
    SINGLE_USER_MODE: bool = False
    SINGLE_USER_NAME: str = "会意读者"

    # 书籍文件存储目录（相对于项目根目录）
    BOOKS_DIR: Path = Path(__file__).parent.parent.parent.parent / "static" / "books"
    PUBLIC_BOOKS_DIR: Path = (
        Path(__file__).parent.parent.parent.parent / "static" / "public_books"
    )


settings = Settings()
