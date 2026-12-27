from datetime import UTC, datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine
from sqlmodel.pool import StaticPool

from app.api.routes import highlights as highlights_routes
from app.db.session import get_session
from app.models.models import Book, Highlight, User


@pytest.fixture(name="hl_session")
def hl_session_fixture():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


@pytest.fixture(name="hl_client")
def hl_client_fixture(hl_session: Session):
    test_app = FastAPI()
    test_app.include_router(highlights_routes.router, prefix="/api")

    def get_session_override():
        return hl_session

    test_app.dependency_overrides[get_session] = get_session_override
    with TestClient(test_app) as c:
        yield c
    test_app.dependency_overrides.clear()


def _seed_user_and_books(
    session: Session,
) -> tuple[User, Book, Book, User, Book]:
    user = User(username="reader_a", password_hash="hashed")
    other_user = User(username="reader_b", password_hash="hashed")
    session.add(user)
    session.add(other_user)
    session.commit()
    session.refresh(user)
    session.refresh(other_user)

    book1 = Book(
        user_id=user.id,
        title="红楼梦",
        author="曹雪芹",
        filepath="honglou.txt",
    )
    book2 = Book(
        user_id=user.id,
        title="Walden",
        author="Henry David Thoreau",
        filepath="walden.txt",
    )
    other_book = Book(
        user_id=other_user.id,
        title="三体",
        author="刘慈欣",
        filepath="santi.txt",
    )
    session.add(book1)
    session.add(book2)
    session.add(other_book)
    session.commit()
    session.refresh(book1)
    session.refresh(book2)
    session.refresh(other_book)
    return user, book1, book2, other_user, other_book


def test_highlights_crud_and_ordering(
    hl_client: TestClient, hl_session: Session
) -> None:
    user, book1, _, _, _ = _seed_user_and_books(hl_session)

    create1 = hl_client.post(
        "/api/highlights",
        json={
            "user_id": user.id,
            "book_id": book1.id,
            "selected_text": "满纸荒唐言，一把辛酸泪。",
            "note": "开篇诗",
            "color": "amber",
            "page_index": 0,
            "start_offset": 10,
            "end_offset": 22,
            "chapter_title": "第一回",
        },
    )
    assert create1.status_code == 200
    h1 = create1.json()
    assert h1["book_title"] == "红楼梦"
    assert h1["book_author"] == "曹雪芹"
    assert h1["color"] == "amber"
    assert h1["note"] == "开篇诗"
    assert h1["page_index"] == 0
    assert h1["start_offset"] == 10
    assert h1["end_offset"] == 22
    assert h1["chapter_title"] == "第一回"

    # Backdate h1 so ordering assertions do not depend on clock granularity.
    h1_row = hl_session.get(Highlight, h1["id"])
    assert h1_row is not None
    earlier = datetime.now(UTC) - timedelta(minutes=5)
    h1_row.created_at = earlier
    h1_row.updated_at = earlier
    hl_session.add(h1_row)
    hl_session.commit()

    create2 = hl_client.post(
        "/api/highlights",
        json={
            "user_id": user.id,
            "book_id": book1.id,
            "selected_text": "都云作者痴，谁解其中味。",
            "color": "indigo",
            "page_index": 1,
            "chapter_title": "第一回",
        },
    )
    assert create2.status_code == 200
    h2 = create2.json()

    listed = hl_client.get("/api/highlights", params={"user_id": user.id})
    assert listed.status_code == 200
    items = listed.json()["highlights"]
    assert [item["id"] for item in items] == [h2["id"], h1["id"]]

    # Partial update on h1 bumps updated_at and moves it to the top.
    prev_updated_at = h1["updated_at"]
    patch_note = hl_client.patch(
        f"/api/highlights/{h1['id']}",
        json={"note": "修订后的感悟"},
    )
    assert patch_note.status_code == 200
    updated_h1 = patch_note.json()
    assert updated_h1["note"] == "修订后的感悟"
    assert updated_h1["color"] == "amber"
    assert updated_h1["updated_at"] != prev_updated_at

    # Partial update changing only color keeps note intact.
    patch_color = hl_client.patch(
        f"/api/highlights/{h1['id']}",
        json={"color": "rose"},
    )
    assert patch_color.status_code == 200
    assert patch_color.json()["note"] == "修订后的感悟"
    assert patch_color.json()["color"] == "rose"

    relisted = hl_client.get("/api/highlights", params={"user_id": user.id})
    assert [item["id"] for item in relisted.json()["highlights"]] == [
        h1["id"],
        h2["id"],
    ]

    deleted = hl_client.delete(f"/api/highlights/{h1['id']}")
    assert deleted.status_code == 200
    assert deleted.json() == {"message": "Delete successful"}

    after_delete = hl_client.get("/api/highlights", params={"user_id": user.id})
    assert [item["id"] for item in after_delete.json()["highlights"]] == [h2["id"]]


def test_highlights_filtering_and_user_isolation(
    hl_client: TestClient, hl_session: Session
) -> None:
    user, book1, book2, other_user, other_book = _seed_user_and_books(hl_session)

    h_text = hl_client.post(
        "/api/highlights",
        json={
            "user_id": user.id,
            "book_id": book1.id,
            "selected_text": "假作真时真亦假",
            "note": "太虚幻境联语",
            "color": "sage",
            "chapter_title": "第一回",
        },
    ).json()
    h_walden = hl_client.post(
        "/api/highlights",
        json={
            "user_id": user.id,
            "book_id": book2.id,
            "selected_text": (
                "I went to the woods because I wished to live deliberately."
            ),
            "note": "Simplicity quote",
            "color": "amber",
            "chapter_title": "Where I Lived",
        },
    ).json()
    hl_client.post(
        "/api/highlights",
        json={
            "user_id": other_user.id,
            "book_id": other_book.id,
            "selected_text": "不要回答",
            "note": "三体警告",
            "color": "sage",
        },
    )

    by_book = hl_client.get(
        "/api/highlights", params={"user_id": user.id, "book_id": book1.id}
    )
    assert [x["id"] for x in by_book.json()["highlights"]] == [h_text["id"]]

    by_color = hl_client.get(
        "/api/highlights", params={"user_id": user.id, "color": "amber"}
    )
    assert [x["id"] for x in by_color.json()["highlights"]] == [h_walden["id"]]

    # Match selected_text (case-insensitive)
    q_text = hl_client.get(
        "/api/highlights", params={"user_id": user.id, "q": "DELIBERATELY"}
    )
    assert [x["id"] for x in q_text.json()["highlights"]] == [h_walden["id"]]

    # Match note
    q_note = hl_client.get(
        "/api/highlights", params={"user_id": user.id, "q": "太虚幻境"}
    )
    assert [x["id"] for x in q_note.json()["highlights"]] == [h_text["id"]]

    # Match chapter_title (case-insensitive)
    q_chapter = hl_client.get(
        "/api/highlights", params={"user_id": user.id, "q": "where i lived"}
    )
    assert [x["id"] for x in q_chapter.json()["highlights"]] == [h_walden["id"]]

    # Match book title (case-insensitive)
    q_title = hl_client.get(
        "/api/highlights", params={"user_id": user.id, "q": "walden"}
    )
    assert [x["id"] for x in q_title.json()["highlights"]] == [h_walden["id"]]

    # Combined filters exclude non-matching records
    q_combined = hl_client.get(
        "/api/highlights",
        params={"user_id": user.id, "color": "sage", "q": "walden"},
    )
    assert q_combined.json()["highlights"] == []

    # Other user's highlight is isolated
    all_user_items = hl_client.get("/api/highlights", params={"user_id": user.id})
    assert {x["id"] for x in all_user_items.json()["highlights"]} == {
        h_text["id"],
        h_walden["id"],
    }


def test_export_highlights_markdown(hl_client: TestClient, hl_session: Session) -> None:
    user, book1, book2, _, _ = _seed_user_and_books(hl_session)

    # Empty state export
    empty_resp = hl_client.get("/api/highlights/export", params={"user_id": user.id})
    assert empty_resp.status_code == 200
    assert empty_resp.headers["content-type"].startswith("text/markdown")
    assert "charset=utf-8" in empty_resp.headers["content-type"].lower()
    assert (
        empty_resp.headers["content-disposition"]
        == 'attachment; filename="huiyi-notes.md"'
    )
    assert "暂无划线或笔记" in empty_resp.text

    hl_client.post(
        "/api/highlights",
        json={
            "user_id": user.id,
            "book_id": book1.id,
            "selected_text": "第一行引用\n第二行引用",
            "note": "这是我的读书笔记",
            "color": "amber",
            "page_index": 2,
            "chapter_title": "第一回 甄士隐梦幻识通灵",
        },
    )
    hl_client.post(
        "/api/highlights",
        json={
            "user_id": user.id,
            "book_id": book1.id,
            "selected_text": "没有备注的一句",
            "note": "",
            "color": "indigo",
            "page_index": 4,
            "chapter_title": "第一回 甄士隐梦幻识通灵",
        },
    )
    hl_client.post(
        "/api/highlights",
        json={
            "user_id": user.id,
            "book_id": book2.id,
            "selected_text": "Simplify, simplify.",
            "note": "Core thesis",
            "color": "sage",
            "page_index": 0,
            "chapter_title": "Economy",
        },
    )

    today = datetime.now(UTC).strftime("%Y-%m-%d")

    all_resp = hl_client.get("/api/highlights/export", params={"user_id": user.id})
    assert all_resp.status_code == 200
    assert all_resp.headers["content-type"].startswith("text/markdown")
    assert (
        all_resp.headers["content-disposition"]
        == 'attachment; filename="huiyi-notes.md"'
    )
    md = all_resp.text
    assert "## 《红楼梦》 — 曹雪芹" in md
    assert "## 《Walden》 — Henry David Thoreau" in md
    assert md.count("### 第一回 甄士隐梦幻识通灵") == 1
    assert "> 第一行引用\n> 第二行引用" in md
    assert "**笔记**：这是我的读书笔记" in md
    assert md.count("**笔记**：") == 2  # empty note omitted
    assert f"第 3 页 · {today}" in md
    assert f"第 5 页 · {today}" in md
    assert "> Simplify, simplify." in md
    assert "**笔记**：Core thesis" in md

    single_resp = hl_client.get(
        "/api/highlights/export",
        params={"user_id": user.id, "book_id": book2.id},
    )
    assert single_resp.status_code == 200
    single_md = single_resp.text
    assert "## 《Walden》 — Henry David Thoreau" in single_md
    assert "红楼梦" not in single_md


def test_bookmarks_crud_and_upsert_idempotency(
    hl_client: TestClient, hl_session: Session
) -> None:
    user, book1, _, _, _ = _seed_user_and_books(hl_session)

    # Create out of page order
    b5 = hl_client.post(
        "/api/bookmarks",
        json={
            "user_id": user.id,
            "book_id": book1.id,
            "page_index": 5,
            "chapter_title": "第三回",
            "excerpt": "第5页摘录",
        },
    )
    assert b5.status_code == 200

    b1 = hl_client.post(
        "/api/bookmarks",
        json={
            "user_id": user.id,
            "book_id": book1.id,
            "page_index": 1,
            "chapter_title": "第一回",
            "excerpt": "第1页摘录",
        },
    )
    assert b1.status_code == 200
    b1_id = b1.json()["id"]

    b3 = hl_client.post(
        "/api/bookmarks",
        json={
            "user_id": user.id,
            "book_id": book1.id,
            "page_index": 3,
            "chapter_title": "第二回",
            "excerpt": "第3页摘录",
        },
    )
    assert b3.status_code == 200

    # Upsert on existing (user_id, book_id, page_index)
    b1_upsert = hl_client.post(
        "/api/bookmarks",
        json={
            "user_id": user.id,
            "book_id": book1.id,
            "page_index": 1,
            "chapter_title": "第一回（更新）",
            "excerpt": "新的摘录",
        },
    )
    assert b1_upsert.status_code == 200
    assert b1_upsert.json()["id"] == b1_id
    assert b1_upsert.json()["chapter_title"] == "第一回（更新）"
    assert b1_upsert.json()["excerpt"] == "新的摘录"

    listed = hl_client.get(
        "/api/bookmarks", params={"user_id": user.id, "book_id": book1.id}
    )
    assert listed.status_code == 200
    bookmarks = listed.json()["bookmarks"]
    assert [bm["page_index"] for bm in bookmarks] == [1, 3, 5]
    assert bookmarks[0]["id"] == b1_id

    deleted = hl_client.delete(f"/api/bookmarks/{b1_id}")
    assert deleted.status_code == 200
    assert deleted.json() == {"message": "Delete successful"}

    after_delete = hl_client.get(
        "/api/bookmarks", params={"user_id": user.id, "book_id": book1.id}
    )
    assert [bm["page_index"] for bm in after_delete.json()["bookmarks"]] == [3, 5]


def test_highlights_and_bookmarks_error_cases(
    hl_client: TestClient, hl_session: Session
) -> None:
    user, book1, _, _, other_book = _seed_user_and_books(hl_session)

    # 404 cases for missing/mismatched user/book/resources
    assert (
        hl_client.post(
            "/api/highlights",
            json={
                "user_id": "missing-user",
                "book_id": book1.id,
                "selected_text": "text",
            },
        ).status_code
        == 404
    )
    assert (
        hl_client.post(
            "/api/highlights",
            json={
                "user_id": user.id,
                "book_id": "missing-book",
                "selected_text": "text",
            },
        ).status_code
        == 404
    )
    assert (
        hl_client.post(
            "/api/highlights",
            json={
                "user_id": user.id,
                "book_id": other_book.id,
                "selected_text": "text",
            },
        ).status_code
        == 404
    )
    assert (
        hl_client.patch(
            "/api/highlights/nonexistent", json={"note": "updated"}
        ).status_code
        == 404
    )
    assert hl_client.delete("/api/highlights/nonexistent").status_code == 404

    assert (
        hl_client.post(
            "/api/bookmarks",
            json={
                "user_id": "missing-user",
                "book_id": book1.id,
                "page_index": 0,
            },
        ).status_code
        == 404
    )
    assert (
        hl_client.post(
            "/api/bookmarks",
            json={
                "user_id": user.id,
                "book_id": "missing-book",
                "page_index": 0,
            },
        ).status_code
        == 404
    )
    assert (
        hl_client.post(
            "/api/bookmarks",
            json={
                "user_id": user.id,
                "book_id": other_book.id,
                "page_index": 0,
            },
        ).status_code
        == 404
    )
    assert hl_client.delete("/api/bookmarks/nonexistent").status_code == 404

    # 422 validation errors
    assert (
        hl_client.post(
            "/api/highlights",
            json={
                "user_id": user.id,
                "book_id": book1.id,
                "selected_text": "   ",
            },
        ).status_code
        == 422
    )
    assert (
        hl_client.post(
            "/api/highlights",
            json={
                "user_id": user.id,
                "book_id": book1.id,
                "selected_text": "valid text",
                "color": "purple",
            },
        ).status_code
        == 422
    )

    created = hl_client.post(
        "/api/highlights",
        json={
            "user_id": user.id,
            "book_id": book1.id,
            "selected_text": "valid text",
        },
    ).json()
    assert (
        hl_client.patch(
            f"/api/highlights/{created['id']}", json={"color": "invalid"}
        ).status_code
        == 422
    )

    assert hl_client.get("/api/highlights").status_code == 422
    assert (
        hl_client.get("/api/bookmarks", params={"user_id": user.id}).status_code == 422
    )
    assert (
        hl_client.post(
            "/api/bookmarks",
            json={"user_id": user.id, "book_id": book1.id},
        ).status_code
        == 422
    )
