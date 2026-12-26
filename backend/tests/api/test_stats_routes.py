from __future__ import annotations

from collections.abc import Generator
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine
from sqlmodel.pool import StaticPool

from app.api.routes import stats as stats_routes
from app.db.session import get_session
from app.models.models import Book, ChatSession, Highlight, ReadingLog, User


@pytest.fixture(name="stats_session")
def stats_session_fixture() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


@pytest.fixture(name="stats_client")
def stats_client_fixture(
    stats_session: Session,
) -> Generator[TestClient, None, None]:
    test_app = FastAPI()
    test_app.include_router(stats_routes.router, prefix="/api")

    def override_get_session() -> Generator[Session, None, None]:
        yield stats_session

    test_app.dependency_overrides[get_session] = override_get_session
    with TestClient(test_app) as client:
        yield client
    test_app.dependency_overrides.clear()


def _create_user(session: Session, username: str = "reader") -> User:
    user = User(username=username, password_hash="hashed")
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


def _create_book(
    session: Session,
    user_id: str,
    title: str,
    *,
    author: str = "Author",
    progress: int = 0,
    added_at: datetime | None = None,
    last_read_at: datetime | None = None,
) -> Book:
    book = Book(
        user_id=user_id,
        title=title,
        author=author,
        filepath=f"{title}.txt",
        progress=progress,
        added_at=added_at or datetime.now(UTC),
        last_read_at=last_read_at,
    )
    session.add(book)
    session.commit()
    session.refresh(book)
    return book


def test_reading_activity_upsert_and_default_date(
    stats_client: TestClient, stats_session: Session
) -> None:
    user = _create_user(stats_session)
    book = _create_book(stats_session, user.id, "红楼梦")
    assert book.last_read_at is None

    today_str = datetime.now(UTC).date().isoformat()
    resp1 = stats_client.post(
        "/api/reading_activity",
        json={
            "user_id": user.id,
            "book_id": book.id,
            "duration_seconds": 120,
            "pages_read": 3,
        },
    )
    assert resp1.status_code == 200
    assert resp1.json() == {
        "success": True,
        "read_date": today_str,
        "duration_seconds": 120,
        "pages_read": 3,
    }

    resp2 = stats_client.post(
        "/api/reading_activity",
        json={
            "user_id": user.id,
            "book_id": book.id,
            "duration_seconds": 90,
            "pages_read": 2,
            "read_date": today_str,
        },
    )
    assert resp2.status_code == 200
    assert resp2.json() == {
        "success": True,
        "read_date": today_str,
        "duration_seconds": 210,
        "pages_read": 5,
    }

    stats_session.refresh(book)
    assert book.last_read_at is not None


def test_reading_activity_negative_clamping(
    stats_client: TestClient, stats_session: Session
) -> None:
    user = _create_user(stats_session)
    book = _create_book(stats_session, user.id, "道德经")

    resp1 = stats_client.post(
        "/api/reading_activity",
        json={
            "user_id": user.id,
            "book_id": book.id,
            "duration_seconds": -50,
            "pages_read": -10,
            "read_date": "2026-06-01",
        },
    )
    assert resp1.status_code == 200
    assert resp1.json() == {
        "success": True,
        "read_date": "2026-06-01",
        "duration_seconds": 0,
        "pages_read": 0,
    }

    stats_client.post(
        "/api/reading_activity",
        json={
            "user_id": user.id,
            "book_id": book.id,
            "duration_seconds": 60,
            "pages_read": 4,
            "read_date": "2026-06-01",
        },
    )
    resp2 = stats_client.post(
        "/api/reading_activity",
        json={
            "user_id": user.id,
            "book_id": book.id,
            "duration_seconds": -30,
            "pages_read": -2,
            "read_date": "2026-06-01",
        },
    )
    assert resp2.status_code == 200
    assert resp2.json()["duration_seconds"] == 60
    assert resp2.json()["pages_read"] == 4


def test_reading_activity_does_not_update_other_users_book(
    stats_client: TestClient, stats_session: Session
) -> None:
    owner = _create_user(stats_session, username="owner")
    other = _create_user(stats_session, username="other")
    book = _create_book(stats_session, owner.id, "Private Book")

    resp = stats_client.post(
        "/api/reading_activity",
        json={
            "user_id": other.id,
            "book_id": book.id,
            "duration_seconds": 30,
            "pages_read": 1,
        },
    )
    assert resp.status_code == 200
    stats_session.refresh(book)
    assert book.last_read_at is None


@pytest.mark.parametrize(
    "bad_date",
    ["2026-1-5", "2026-13-01", "2026-02-30", "not-a-date", "", "2026-01-01T00:00:00"],
)
def test_reading_activity_invalid_date(
    stats_client: TestClient, stats_session: Session, bad_date: str
) -> None:
    user = _create_user(stats_session)
    book = _create_book(stats_session, user.id, "Book")

    resp = stats_client.post(
        "/api/reading_activity",
        json={
            "user_id": user.id,
            "book_id": book.id,
            "duration_seconds": 60,
            "read_date": bad_date,
        },
    )
    assert resp.status_code == 422


def test_unknown_user_returns_404(stats_client: TestClient) -> None:
    resp_post = stats_client.post(
        "/api/reading_activity",
        json={
            "user_id": "missing-user",
            "book_id": "missing-book",
            "duration_seconds": 10,
        },
    )
    assert resp_post.status_code == 404

    resp_get = stats_client.get("/api/stats", params={"user_id": "missing-user"})
    assert resp_get.status_code == 404


def test_stats_empty_user(stats_client: TestClient, stats_session: Session) -> None:
    user = _create_user(stats_session)
    resp = stats_client.get("/api/stats", params={"user_id": user.id})
    assert resp.status_code == 200
    assert resp.json() == {
        "total_books": 0,
        "finished_books": 0,
        "reading_books": 0,
        "unread_books": 0,
        "total_highlights": 0,
        "total_chat_sessions": 0,
        "total_reading_seconds": 0,
        "total_reading_minutes": 0,
        "total_pages_read": 0,
        "current_streak_days": 0,
        "longest_streak_days": 0,
        "active_days": 0,
        "calendar": [],
        "recent_books": [],
    }


def test_stats_aggregation_and_books_breakdown(
    stats_client: TestClient, stats_session: Session
) -> None:
    user = _create_user(stats_session)
    other = _create_user(stats_session, username="other")

    b_done = _create_book(stats_session, user.id, "Book Done", progress=100)
    b_reading = _create_book(stats_session, user.id, "Book Reading", progress=45)
    _create_book(stats_session, user.id, "Book Unread", progress=0)
    _create_book(stats_session, other.id, "Other Book", progress=100)

    stats_session.add_all(
        [
            Highlight(
                user_id=user.id, book_id=b_done.id, selected_text="Quote 1", note="n1"
            ),
            Highlight(user_id=user.id, book_id=b_reading.id, selected_text="Quote 2"),
            Highlight(user_id=other.id, book_id=b_done.id, selected_text="Other quote"),
            ChatSession(user_id=user.id, book_id=b_reading.id, title="Chat 1"),
            ChatSession(user_id=other.id, book_id=b_done.id, title="Other chat"),
            ReadingLog(
                user_id=user.id,
                book_id=b_done.id,
                read_date="2026-05-02",
                duration_seconds=100,
                pages_read=4,
            ),
            ReadingLog(
                user_id=user.id,
                book_id=b_reading.id,
                read_date="2026-05-02",
                duration_seconds=50,
                pages_read=2,
            ),
            ReadingLog(
                user_id=user.id,
                book_id="deleted-book-id",
                read_date="2026-05-01",
                duration_seconds=35,
                pages_read=1,
            ),
            # Zero activity row should be excluded from calendar & active_days
            ReadingLog(
                user_id=user.id,
                book_id=b_reading.id,
                read_date="2026-05-03",
                duration_seconds=0,
                pages_read=0,
            ),
        ]
    )
    stats_session.commit()

    resp = stats_client.get("/api/stats", params={"user_id": user.id})
    assert resp.status_code == 200
    data = resp.json()

    assert data["total_books"] == 3
    assert data["finished_books"] == 1
    assert data["reading_books"] == 1
    assert data["unread_books"] == 1
    assert data["total_highlights"] == 2
    assert data["total_chat_sessions"] == 1
    assert data["total_reading_seconds"] == 185
    assert data["total_reading_minutes"] == round(185 / 60)
    assert data["total_pages_read"] == 7
    assert data["active_days"] == 2

    calendar = data["calendar"]
    assert [d["date"] for d in calendar] == ["2026-05-01", "2026-05-02"]
    assert calendar[0]["books"] == [
        {"book_id": "deleted-book-id", "title": "已删除书籍"}
    ]
    assert calendar[1]["duration_seconds"] == 150
    assert calendar[1]["pages_read"] == 6
    assert {b["book_id"] for b in calendar[1]["books"]} == {b_done.id, b_reading.id}


@pytest.mark.parametrize(
    ("offsets", "expected_current", "expected_longest"),
    [
        ([], 0, 0),
        ([0], 1, 1),
        ([1], 1, 1),
        ([0, 1, 2], 3, 3),
        ([1, 2, 3], 3, 3),
        ([0, 2], 1, 1),
        ([2, 3], 0, 2),
        ([0, 1, 10, 11, 12, 13, 14, 15], 2, 6),
    ],
)
def test_streak_edge_cases(
    stats_client: TestClient,
    stats_session: Session,
    offsets: list[int],
    expected_current: int,
    expected_longest: int,
) -> None:
    user = _create_user(stats_session, username=f"u_{'_'.join(map(str, offsets))}")
    book = _create_book(stats_session, user.id, "Streak Book")
    today = datetime.now(UTC).date()

    for days_ago in offsets:
        stats_session.add(
            ReadingLog(
                user_id=user.id,
                book_id=book.id,
                read_date=(today - timedelta(days=days_ago)).isoformat(),
                duration_seconds=60,
                pages_read=1,
            )
        )
    stats_session.commit()

    resp = stats_client.get("/api/stats", params={"user_id": user.id})
    assert resp.status_code == 200
    data = resp.json()
    assert data["current_streak_days"] == expected_current
    assert data["longest_streak_days"] == expected_longest


def test_stats_year_filtering(stats_client: TestClient, stats_session: Session) -> None:
    user = _create_user(stats_session)
    book = _create_book(stats_session, user.id, "Yearly Book")

    stats_session.add_all(
        [
            ReadingLog(
                user_id=user.id,
                book_id=book.id,
                read_date="2025-12-30",
                duration_seconds=60,
                pages_read=2,
            ),
            ReadingLog(
                user_id=user.id,
                book_id=book.id,
                read_date="2025-12-31",
                duration_seconds=120,
                pages_read=3,
            ),
            ReadingLog(
                user_id=user.id,
                book_id=book.id,
                read_date="2026-01-01",
                duration_seconds=180,
                pages_read=5,
            ),
        ]
    )
    stats_session.commit()

    resp_2025 = stats_client.get(
        "/api/stats", params={"user_id": user.id, "year": 2025}
    )
    assert resp_2025.status_code == 200
    d25 = resp_2025.json()
    assert d25["active_days"] == 2
    assert [c["date"] for c in d25["calendar"]] == ["2025-12-30", "2025-12-31"]
    assert d25["total_reading_seconds"] == 360
    assert d25["longest_streak_days"] == 3

    resp_2026 = stats_client.get(
        "/api/stats", params={"user_id": user.id, "year": 2026}
    )
    assert resp_2026.status_code == 200
    d26 = resp_2026.json()
    assert d26["active_days"] == 1
    assert [c["date"] for c in d26["calendar"]] == ["2026-01-01"]

    resp_all = stats_client.get("/api/stats", params={"user_id": user.id})
    assert resp_all.status_code == 200
    assert resp_all.json()["active_days"] == 3


def test_recent_books_ordering_and_limit(
    stats_client: TestClient, stats_session: Session
) -> None:
    user = _create_user(stats_session)
    base = datetime(2026, 6, 1, 12, 0, tzinfo=UTC)

    _create_book(
        stats_session,
        user.id,
        "Read Latest",
        added_at=base,
        last_read_at=base + timedelta(days=5),
        progress=50,
    )
    _create_book(
        stats_session,
        user.id,
        "Read Older",
        added_at=base + timedelta(days=1),
        last_read_at=base + timedelta(days=2),
        progress=20,
    )
    _create_book(
        stats_session,
        user.id,
        "Unread Newest",
        added_at=base + timedelta(days=10),
        last_read_at=None,
    )
    _create_book(
        stats_session,
        user.id,
        "Unread Middle",
        added_at=base + timedelta(days=8),
        last_read_at=None,
    )
    _create_book(
        stats_session,
        user.id,
        "Unread Third",
        added_at=base + timedelta(days=6),
        last_read_at=None,
    )
    _create_book(
        stats_session,
        user.id,
        "Unread Dropped 1",
        added_at=base + timedelta(days=4),
        last_read_at=None,
    )
    _create_book(
        stats_session,
        user.id,
        "Unread Dropped 2",
        added_at=base + timedelta(days=3),
        last_read_at=None,
    )

    resp = stats_client.get("/api/stats", params={"user_id": user.id})
    assert resp.status_code == 200
    recent = resp.json()["recent_books"]
    assert len(recent) == 5
    assert [b["title"] for b in recent] == [
        "Read Latest",
        "Read Older",
        "Unread Newest",
        "Unread Middle",
        "Unread Third",
    ]
    assert recent[0]["last_read_at"] is not None
    assert recent[2]["last_read_at"] is None
