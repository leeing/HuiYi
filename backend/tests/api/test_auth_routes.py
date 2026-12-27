from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.core.config import settings
from app.models.models import Book, User
from app.services.auth_service import DEFAULT_BOOKS


def test_register_success(client: TestClient) -> None:
    resp = client.post(
        "/api/register", json={"username": "alice", "password": "testpass"}
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "user_id" in data
    assert data["message"] == "Success"


def test_register_duplicate_username(client: TestClient) -> None:
    client.post("/api/register", json={"username": "bob", "password": "testpass"})
    resp = client.post(
        "/api/register", json={"username": "bob", "password": "testpass2"}
    )
    assert resp.status_code == 400
    assert "Username taken" in resp.json()["detail"]


def test_login_success(client: TestClient) -> None:
    client.post("/api/register", json={"username": "carol", "password": "testpass"})
    resp = client.post("/api/login", json={"username": "carol", "password": "testpass"})
    assert resp.status_code == 200
    assert resp.json()["message"] == "Login successful"


def test_login_wrong_password(client: TestClient) -> None:
    client.post("/api/register", json={"username": "dave", "password": "correct"})
    resp = client.post("/api/login", json={"username": "dave", "password": "wrongpass"})
    assert resp.status_code == 401


def test_login_unknown_user(client: TestClient) -> None:
    resp = client.post("/api/login", json={"username": "ghost", "password": "anypass"})
    assert resp.status_code == 401


def test_app_config_multi_user_mode(
    client: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "SINGLE_USER_MODE", False)
    monkeypatch.setattr(settings, "DASHSCOPE_API_KEY", "")

    before_count = len(session.exec(select(User)).all())
    resp = client.get("/api/app_config")
    assert resp.status_code == 200
    assert resp.json() == {
        "single_user_mode": False,
        "has_default_ai_key": False,
        "default_user": None,
    }
    assert len(session.exec(select(User)).all()) == before_count

    monkeypatch.setattr(settings, "DASHSCOPE_API_KEY", "sk-test-key")
    resp_key = client.get("/api/app_config")
    assert resp_key.status_code == 200
    assert resp_key.json()["has_default_ai_key"] is True
    assert resp_key.json()["default_user"] is None


def test_app_config_single_user_mode_idempotent(
    client: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "SINGLE_USER_MODE", True)
    monkeypatch.setattr(settings, "SINGLE_USER_NAME", "家庭主人")
    monkeypatch.setattr(settings, "DASHSCOPE_API_KEY", "sk-demo")

    resp1 = client.get("/api/app_config")
    assert resp1.status_code == 200
    data1 = resp1.json()
    assert data1["single_user_mode"] is True
    assert data1["has_default_ai_key"] is True
    default_user = data1["default_user"]
    assert default_user is not None
    assert default_user["username"] == "家庭主人"
    assert default_user["avatar"] == "default_avatar_1.svg"
    assert default_user["signature"] == "懂书也懂你"
    assert "password_hash" not in default_user

    books_after_first = session.exec(
        select(Book).where(Book.user_id == default_user["user_id"])
    ).all()
    assert len(books_after_first) == len(DEFAULT_BOOKS)

    users_after_first = session.exec(
        select(User).where(User.username == "家庭主人")
    ).all()
    assert len(users_after_first) == 1
    assert users_after_first[0].password_hash

    resp2 = client.get("/api/app_config")
    assert resp2.status_code == 200
    assert resp2.json()["default_user"]["user_id"] == default_user["user_id"]
    users_after_second = session.exec(
        select(User).where(User.username == "家庭主人")
    ).all()
    assert len(users_after_second) == 1
    books_after_second = session.exec(
        select(Book).where(Book.user_id == default_user["user_id"])
    ).all()
    assert len(books_after_second) == len(DEFAULT_BOOKS)


def test_profiles_list_order_and_no_password_hash(
    client: TestClient, session: Session
) -> None:
    r1 = client.post(
        "/api/register",
        json={
            "username": "family_mom",
            "password": "pw1",
            "avatar": "default_avatar_2.svg",
            "signature": "喜欢散文",
        },
    )
    r2 = client.post(
        "/api/register",
        json={
            "username": "family_dad",
            "password": "pw2",
            "avatar": "default_avatar_3.svg",
            "signature": "历史迷",
        },
    )
    assert r1.status_code == 200
    assert r2.status_code == 200

    # Assign explicit timestamps so created_at ordering is deterministic
    u1 = session.get(User, r1.json()["user_id"])
    u2 = session.get(User, r2.json()["user_id"])
    assert u1 is not None and u2 is not None
    base = datetime(2026, 1, 1, 0, 0, tzinfo=UTC)
    u1.created_at = base + timedelta(days=1)
    u2.created_at = base + timedelta(days=2)
    session.add_all([u1, u2])
    session.commit()

    resp = client.get("/api/profiles")
    assert resp.status_code == 200
    assert "password_hash" not in resp.text

    profiles = resp.json()["profiles"]
    usernames = [p["username"] for p in profiles]
    assert "family_mom" in usernames
    assert "family_dad" in usernames
    assert usernames.index("family_mom") < usernames.index("family_dad")

    for item in profiles:
        assert set(item.keys()) == {"user_id", "username", "avatar", "signature"}
