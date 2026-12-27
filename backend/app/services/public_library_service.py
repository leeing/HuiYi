from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from sqlmodel import Session, select

from app.core.config import settings
from app.models.models import Book, User
from app.schemas.public_library import (
    AddPublicBookResponse,
    PublicBookItem,
    PublicLibraryResponse,
)


@dataclass(frozen=True)
class PublicCatalogEntry:
    slug: str
    title: str
    author: str
    era: str
    category: str
    description: str


PUBLIC_CATALOG: list[PublicCatalogEntry] = [
    PublicCatalogEntry(
        slug="daodejing",
        title="道德经",
        author="老子",
        era="先秦",
        category="哲学思想",
        description="道家经典八十一章，涵盖宇宙本体、修身处世与治国之道，言简意赅，历久弥新。",
    ),
    PublicCatalogEntry(
        slug="sunzibingfa",
        title="孙子兵法",
        author="孙武",
        era="春秋",
        category="兵法史籍",
        description="中国现存最早的系统性兵书，精选始计、作战、谋攻、军形、兵势、虚实等核心篇章，蕴含深刻战略智慧。",
    ),
    PublicCatalogEntry(
        slug="lunyu",
        title="论语精选",
        author="孔子及其弟子",
        era="春秋",
        category="哲学思想",
        description="儒家核心典籍，精选学而、为政、里仁、雍也、述而、子罕、颜渊七篇名章，阐发仁礼与修身之道。",
    ),
    PublicCatalogEntry(
        slug="shijing",
        title="诗经精选",
        author="佚名",
        era="先秦",
        category="诗词散文",
        description="中国最早的诗歌总集，甄选关雎、桃夭、静女、氓、蒹葭、无衣、七月、采薇等国风与小雅名篇。",
    ),
    PublicCatalogEntry(
        slug="shishuoxinyu",
        title="世说新语精选",
        author="刘义庆",
        era="南朝宋",
        category="古典文学",
        description="魏晋志人小说代表作，收录《德行第一》经典轶事，尽显名士风骨、清谈雅量与仁恕高风。",
    ),
    PublicCatalogEntry(
        slug="fushengliuji",
        title="浮生六记精选",
        author="沈复",
        era="清代",
        category="古典文学",
        description="自传体散文名作，精选《闺房记乐》与《闲情记趣》，记述布衣雅致生活与深挚夫妻情谊。",
    ),
    PublicCatalogEntry(
        slug="taoanmengyi",
        title="陶庵梦忆精选",
        author="张岱",
        era="明末清初",
        category="诗词散文",
        description="晚明小品文巅峰，含《湖心亭看雪》《西湖七月半》《白洋潮》《闵老子茶》等佳作，意境清空隽永。",
    ),
    PublicCatalogEntry(
        slug="tangshi",
        title="唐诗名篇选",
        author="李白、杜甫、王维等",
        era="唐代",
        category="诗词散文",
        description="汇聚王维、李白、杜甫、张若虚、王之涣、崔颢、李商隐等名家二十余首传世佳作，涵盖山水、歌行、边塞与咏怀。",
    ),
    PublicCatalogEntry(
        slug="meditations",
        title="沉思录精选",
        author="马可·奥勒留",
        era="古罗马",
        category="域外经典",
        description=(
            "古罗马斯多葛派哲学名著《Meditations》"
            "（George Long 公版英译本）卷一至卷四节选，探讨理性、克己与内心宁静。"
        ),
    ),
    PublicCatalogEntry(
        slug="walden",
        title="瓦尔登湖节选",
        author="亨利·戴维·梭罗",
        era="19世纪",
        category="域外经典",
        description=(
            "美国超验主义经典《Walden》英文原版节选，"
            "涵盖 Economy、Where I Lived、Solitude 与 Conclusion 四章，"
            "礼赞简朴与独立生活。"
        ),
    ),
]

_CATALOG_BY_SLUG: dict[str, PublicCatalogEntry] = {
    entry.slug: entry for entry in PUBLIC_CATALOG
}


def _get_public_books_dir() -> Path:
    return settings.PUBLIC_BOOKS_DIR


def _public_filepath(slug: str) -> str:
    return f"public/{slug}.txt"


def _resolve_book_path(slug: str) -> Path:
    return _get_public_books_dir() / f"{slug}.txt"


@lru_cache(maxsize=64)
def _cached_word_count(path_str: str, mtime_ns: int, size: int) -> int:
    _ = (mtime_ns, size)
    return len(Path(path_str).read_text(encoding="utf-8"))


def _get_word_count(file_path: Path) -> int:
    if not file_path.is_file():
        return 0
    stat = file_path.stat()
    return _cached_word_count(str(file_path), stat.st_mtime_ns, stat.st_size)


def list_public_books(
    session: Session,
    user_id: str | None = None,
    category: str | None = None,
    q: str | None = None,
) -> PublicLibraryResponse:
    categories = list(dict.fromkeys(entry.category for entry in PUBLIC_CATALOG))

    category_filter = category.strip() if category else ""
    query_filter = q.strip().lower() if q else ""

    by_slug: dict[str, str] = {}
    by_filepath: dict[str, str] = {}
    by_title: dict[str, str] = {}
    if user_id:
        user_books = session.exec(select(Book).where(Book.user_id == user_id)).all()
        for book in user_books:
            if book.source_slug:
                by_slug.setdefault(book.source_slug, book.id)
            by_filepath.setdefault(book.filepath, book.id)
            by_title.setdefault(book.title, book.id)

    items: list[PublicBookItem] = []
    for entry in PUBLIC_CATALOG:
        if (
            category_filter
            and category_filter != "全部"
            and entry.category != category_filter
        ):
            continue

        if query_filter:
            haystack = (
                f"{entry.title} {entry.author} {entry.description} {entry.category}"
            ).lower()
            if query_filter not in haystack:
                continue

        file_path = _resolve_book_path(entry.slug)
        word_count = _get_word_count(file_path)

        shelf_book_id = (
            by_slug.get(entry.slug)
            or by_filepath.get(_public_filepath(entry.slug))
            or by_title.get(entry.title)
        )

        items.append(
            PublicBookItem(
                slug=entry.slug,
                title=entry.title,
                author=entry.author,
                era=entry.era,
                category=entry.category,
                description=entry.description,
                word_count=word_count,
                already_in_shelf=shelf_book_id is not None,
                shelf_book_id=shelf_book_id,
            )
        )

    return PublicLibraryResponse(books=items, categories=categories)


def add_public_book(
    slug: str,
    user_id: str,
    session: Session,
) -> AddPublicBookResponse:
    entry = _CATALOG_BY_SLUG.get(slug)
    if entry is None:
        raise LookupError(f"Unknown public book: {slug}")

    file_path = _resolve_book_path(slug)
    if not file_path.is_file():
        raise LookupError(f"Public book file not found: {slug}.txt")

    user = session.get(User, user_id)
    if user is None:
        raise LookupError(f"User not found: {user_id}")

    public_path = _public_filepath(slug)
    existing = session.exec(
        select(Book).where(
            Book.user_id == user_id,
            (Book.filepath == public_path) | (Book.source_slug == slug),
        )
    ).first()
    if existing is not None:
        return AddPublicBookResponse(
            message="已在书架中",
            book_id=existing.id,
            already_existed=True,
        )

    book = Book(
        user_id=user_id,
        title=entry.title,
        author=entry.author,
        filepath=public_path,
        file_type="txt",
        file_size=file_path.stat().st_size,
        source_slug=slug,
    )
    session.add(book)
    session.commit()
    session.refresh(book)

    return AddPublicBookResponse(
        message="已加入书架",
        book_id=book.id,
        already_existed=False,
    )
