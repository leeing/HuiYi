from collections.abc import Generator

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine, select
from sqlmodel.pool import StaticPool

from app.api.routes import public_library
from app.db.session import get_session
from app.models.models import Book, User


@pytest.fixture(name="pl_session")
def pl_session_fixture() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


@pytest.fixture(name="pl_client")
def pl_client_fixture(pl_session: Session) -> Generator[TestClient, None, None]:
    test_app = FastAPI()
    test_app.include_router(public_library.router, prefix="/api")

    def get_session_override() -> Session:
        return pl_session

    test_app.dependency_overrides[get_session] = get_session_override
    with TestClient(test_app) as client:
        yield client
    test_app.dependency_overrides.clear()


def _create_user(session: Session, username: str = "classic_reader") -> User:
    user = User(username=username, password_hash="hashed-password")
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


def test_list_all_public_books(pl_client: TestClient) -> None:
    resp = pl_client.get("/api/public_library")
    assert resp.status_code == 200
    data = resp.json()

    assert len(data["books"]) == 10
    assert data["categories"] == [
        "哲学思想",
        "兵法史籍",
        "诗词散文",
        "古典文学",
        "域外经典",
    ]

    slugs = {book["slug"] for book in data["books"]}
    assert slugs == {
        "daodejing",
        "sunzibingfa",
        "lunyu",
        "shijing",
        "shishuoxinyu",
        "fushengliuji",
        "taoanmengyi",
        "tangshi",
        "meditations",
        "walden",
    }
    for book in data["books"]:
        assert book["word_count"] >= 1500
        assert book["already_in_shelf"] is False
        assert book["shelf_book_id"] is None


def test_filter_by_category(pl_client: TestClient) -> None:
    resp = pl_client.get("/api/public_library", params={"category": "哲学思想"})
    assert resp.status_code == 200
    data = resp.json()
    slugs = [book["slug"] for book in data["books"]]
    assert slugs == ["daodejing", "lunyu"]
    assert len(data["categories"]) == 5

    resp_all = pl_client.get("/api/public_library", params={"category": "全部"})
    assert resp_all.status_code == 200
    assert len(resp_all.json()["books"]) == 10


def test_filter_by_search_query(pl_client: TestClient) -> None:
    resp_author = pl_client.get("/api/public_library", params={"q": "孙武"})
    assert resp_author.status_code == 200
    assert [book["slug"] for book in resp_author.json()["books"]] == ["sunzibingfa"]

    resp_multi = pl_client.get("/api/public_library", params={"q": "老子"})
    assert resp_multi.status_code == 200
    assert [book["slug"] for book in resp_multi.json()["books"]] == [
        "daodejing",
        "taoanmengyi",
    ]

    resp_case = pl_client.get("/api/public_library", params={"q": "walden"})
    assert resp_case.status_code == 200
    assert [book["slug"] for book in resp_case.json()["books"]] == ["walden"]

    resp_combined = pl_client.get(
        "/api/public_library",
        params={"category": "诗词散文", "q": "西湖"},
    )
    assert resp_combined.status_code == 200
    assert [book["slug"] for book in resp_combined.json()["books"]] == ["taoanmengyi"]


def test_add_public_book_and_idempotency(
    pl_client: TestClient, pl_session: Session
) -> None:
    user = _create_user(pl_session)

    first = pl_client.post(
        "/api/public_library/daodejing/add",
        json={"user_id": user.id},
    )
    assert first.status_code == 200
    first_data = first.json()
    assert first_data["already_existed"] is False
    assert first_data["message"] == "已加入书架"
    book_id = first_data["book_id"]

    db_books = pl_session.exec(select(Book).where(Book.user_id == user.id)).all()
    assert len(db_books) == 1
    assert db_books[0].filepath == "public/daodejing.txt"
    assert db_books[0].source_slug == "daodejing"
    assert db_books[0].file_type == "txt"
    assert db_books[0].file_size > 0

    second = pl_client.post(
        "/api/public_library/daodejing/add",
        json={"user_id": user.id},
    )
    assert second.status_code == 200
    second_data = second.json()
    assert second_data["already_existed"] is True
    assert second_data["message"] == "已在书架中"
    assert second_data["book_id"] == book_id

    db_books_after = pl_session.exec(select(Book).where(Book.user_id == user.id)).all()
    assert len(db_books_after) == 1


def test_already_in_shelf_reflection(
    pl_client: TestClient, pl_session: Session
) -> None:
    user = _create_user(pl_session, "shelf_owner")
    other = _create_user(pl_session, "other_reader")

    add_resp = pl_client.post(
        "/api/public_library/lunyu/add",
        json={"user_id": user.id},
    )
    assert add_resp.status_code == 200
    lunyu_id = add_resp.json()["book_id"]

    # Also verify title-based matching works for pre-existing user books.
    manual_book = Book(
        user_id=user.id,
        title="道德经",
        author="老子",
        filepath="manual_daodejing.txt",
        file_type="txt",
    )
    pl_session.add(manual_book)
    pl_session.commit()
    pl_session.refresh(manual_book)

    owner_list = pl_client.get("/api/public_library", params={"user_id": user.id})
    assert owner_list.status_code == 200
    owner_books = {book["slug"]: book for book in owner_list.json()["books"]}
    assert owner_books["lunyu"]["already_in_shelf"] is True
    assert owner_books["lunyu"]["shelf_book_id"] == lunyu_id
    assert owner_books["daodejing"]["already_in_shelf"] is True
    assert owner_books["daodejing"]["shelf_book_id"] == manual_book.id
    assert owner_books["walden"]["already_in_shelf"] is False
    assert owner_books["walden"]["shelf_book_id"] is None

    other_list = pl_client.get("/api/public_library", params={"user_id": other.id})
    assert other_list.status_code == 200
    assert all(not book["already_in_shelf"] for book in other_list.json()["books"])


def test_add_public_book_404_errors(pl_client: TestClient, pl_session: Session) -> None:
    user = _create_user(pl_session)

    bad_slug = pl_client.post(
        "/api/public_library/nonexistent-book/add",
        json={"user_id": user.id},
    )
    assert bad_slug.status_code == 404

    bad_user = pl_client.post(
        "/api/public_library/daodejing/add",
        json={"user_id": "missing-user-id"},
    )
    assert bad_user.status_code == 404
