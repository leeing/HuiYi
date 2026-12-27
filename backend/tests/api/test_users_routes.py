import base64
from datetime import UTC, datetime

from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.models.models import ReadingLog


def _register(client: TestClient, username: str = "testuser") -> str:
    resp = client.post(
        "/api/register", json={"username": username, "password": "testpass"}
    )
    return resp.json()["user_id"]


def _upload_book(client: TestClient, user_id: str, title: str = "测试书") -> str:
    content = base64.b64encode("书籍内容".encode()).decode()
    resp = client.post(
        "/api/upload",
        json={
            "user_id": user_id,
            "filename": f"{title}.txt",
            "content": content,
            "author": "作者",
        },
    )
    return resp.json()["book_id"]


# --- /api/user_profile ---


def test_user_profile_success(client: TestClient) -> None:
    user_id = _register(client, "alice")
    resp = client.get(f"/api/user_profile?user_id={user_id}")
    assert resp.status_code == 200
    data = resp.json()
    assert data["username"] == "alice"
    assert "avatar" in data
    assert "signature" in data


def test_user_profile_not_found(client: TestClient) -> None:
    resp = client.get("/api/user_profile?user_id=nonexistent-id")
    assert resp.status_code == 404


def test_update_user_profile_success(client: TestClient) -> None:
    user_id = _register(client, "grace")
    resp = client.patch(
        "/api/user_profile",
        json={
            "user_id": user_id,
            "username": "grace_new",
            "avatar": "default_avatar_2.svg",
            "signature": "慢品好书",
        },
    )
    assert resp.status_code == 200
    assert resp.json() == {
        "username": "grace_new",
        "avatar": "default_avatar_2.svg",
        "signature": "慢品好书",
    }

    get_resp = client.get(f"/api/user_profile?user_id={user_id}")
    assert get_resp.status_code == 200
    assert get_resp.json() == resp.json()


def test_update_user_profile_conflict_and_errors(client: TestClient) -> None:
    user_a = _register(client, "user_a")
    _register(client, "user_b")

    conflict_resp = client.patch(
        "/api/user_profile",
        json={"user_id": user_a, "username": "user_b"},
    )
    assert conflict_resp.status_code == 409

    empty_resp = client.patch(
        "/api/user_profile",
        json={"user_id": user_a, "username": "   "},
    )
    assert empty_resp.status_code == 400

    missing_resp = client.patch(
        "/api/user_profile",
        json={"user_id": "nonexistent-id", "signature": "hi"},
    )
    assert missing_resp.status_code == 404


# --- /api/current_book ---


def test_current_book_returns_latest_when_no_current_set(client: TestClient) -> None:
    user_id = _register(client, "carol")
    book_id = _upload_book(client, user_id, "书籍A")
    resp = client.get(f"/api/current_book?user_id={user_id}")
    assert resp.status_code == 200
    data = resp.json()
    assert data["book_id"] == book_id
    assert data["title"] == "书籍A"


def test_current_book_not_found_user(client: TestClient) -> None:
    resp = client.get("/api/current_book?user_id=nonexistent-id")
    assert resp.status_code == 404


# --- /api/update_current_book ---


def test_update_current_book_success(client: TestClient) -> None:
    user_id = _register(client, "dave")
    book_id = _upload_book(client, user_id)
    resp = client.post(
        "/api/update_current_book",
        json={"user_id": user_id, "book_id": book_id},
    )
    assert resp.status_code == 200
    assert resp.json() == {"success": True}


def test_update_current_book_persists(client: TestClient) -> None:
    user_id = _register(client, "eve")
    book_id = _upload_book(client, user_id, "持久化测试书")
    update_resp = client.post(
        "/api/update_current_book",
        json={"user_id": user_id, "book_id": book_id},
    )
    assert update_resp.status_code == 200
    resp = client.get(f"/api/current_book?user_id={user_id}")
    assert resp.status_code == 200
    assert resp.json()["book_id"] == book_id


def test_update_current_book_user_not_found(client: TestClient) -> None:
    resp = client.post(
        "/api/update_current_book",
        json={"user_id": "nonexistent-id", "book_id": "some-book-id"},
    )
    assert resp.status_code == 404


def test_update_current_book_with_progress(client: TestClient) -> None:
    user_id = _register(client, "frank")
    book_id = _upload_book(client, user_id, "进度书")
    resp = client.post(
        "/api/update_current_book",
        json={"user_id": user_id, "book_id": book_id, "progress": 42},
    )
    assert resp.status_code == 200
    assert resp.json() == {"success": True}
    # 验证进度写入：通过 /api/books 查询 progress 字段
    books_resp = client.get(f"/api/books?user_id={user_id}")
    assert books_resp.status_code == 200
    books = books_resp.json()["books"]
    target = next((b for b in books if b["id"] == book_id), None)
    assert target is not None
    assert target["progress"] == 42


def test_update_current_book_persists_page_and_reading_log(
    client: TestClient, session: Session
) -> None:
    user_id = _register(client, "reader_log")
    book_id = _upload_book(client, user_id, "页码书")

    # First page change: 0 -> 5 (increments pages_read to 1)
    resp = client.post(
        "/api/update_current_book",
        json={
            "user_id": user_id,
            "book_id": book_id,
            "progress": 20,
            "current_page": 5,
        },
    )
    assert resp.status_code == 200

    # Same page again: 5 -> 5 (does not increment pages_read)
    resp = client.post(
        "/api/update_current_book",
        json={"user_id": user_id, "book_id": book_id, "current_page": 5},
    )
    assert resp.status_code == 200

    # Another page change: 5 -> 6 (increments pages_read to 2)
    resp = client.post(
        "/api/update_current_book",
        json={"user_id": user_id, "book_id": book_id, "current_page": 6},
    )
    assert resp.status_code == 200

    books = client.get(f"/api/books?user_id={user_id}").json()["books"]
    target = next(b for b in books if b["id"] == book_id)
    assert target["current_page"] == 6
    assert target["last_read_at"] is not None

    today = datetime.now(UTC).strftime("%Y-%m-%d")
    logs = session.exec(
        select(ReadingLog).where(
            ReadingLog.user_id == user_id,
            ReadingLog.book_id == book_id,
            ReadingLog.read_date == today,
        )
    ).all()
    assert len(logs) == 1
    assert logs[0].pages_read == 2
