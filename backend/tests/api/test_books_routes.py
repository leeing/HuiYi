import base64

from fastapi.testclient import TestClient


def _register_and_get_user_id(client: TestClient, username: str = "reader") -> str:
    resp = client.post(
        "/api/register", json={"username": username, "password": "testpass"}
    )
    return resp.json()["user_id"]


def test_get_books_returns_default(client: TestClient) -> None:
    user_id = _register_and_get_user_id(client)
    resp = client.get(f"/api/books?user_id={user_id}")
    assert resp.status_code == 200
    data = resp.json()
    assert "books" in data
    assert len(data["books"]) >= 1
    first = data["books"][0]
    assert "current_page" in first
    assert "last_read_at" in first
    assert "source_slug" in first


def test_upload_and_list_book(client: TestClient) -> None:
    user_id = _register_and_get_user_id(client, "uploader")
    content = base64.b64encode("测试内容".encode()).decode()
    resp = client.post(
        "/api/upload",
        json={
            "user_id": user_id,
            "filename": "test.txt",
            "content": content,
            "author": "作者",
        },
    )
    assert resp.status_code == 200
    assert "book_id" in resp.json()


def test_book_content_returns_toc_and_reading_state(client: TestClient) -> None:
    user_id = _register_and_get_user_id(client, "toc_reader")
    text = "第一章 开端\n这里是正文。\n\n第二章 转折\n继续阅读。"
    encoded = base64.b64encode(text.encode("utf-8")).decode()
    upload_resp = client.post(
        "/api/upload",
        json={
            "user_id": user_id,
            "filename": "toc_book.txt",
            "content": encoded,
            "author": "作者",
        },
    )
    book_id = upload_resp.json()["book_id"]

    client.post(
        "/api/update_current_book",
        json={
            "user_id": user_id,
            "book_id": book_id,
            "progress": 25,
            "current_page": 3,
        },
    )

    resp = client.get(f"/api/book_content?book_id={book_id}")
    assert resp.status_code == 200
    data = resp.json()
    assert data["content"] == text
    assert data["progress"] == 25
    assert data["current_page"] == 3
    assert [item["title"] for item in data["toc"]] == ["第一章 开端", "第二章 转折"]

    dl_resp = client.get(f"/api/book/{book_id}/download")
    assert dl_resp.status_code == 200
    assert dl_resp.text == text

    del_resp = client.delete(f"/api/book/{book_id}")
    assert del_resp.status_code == 200
    assert client.get(f"/api/book/{book_id}/download").status_code == 404
