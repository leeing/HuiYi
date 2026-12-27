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


def test_scanned_pdf_upload_ocr_and_cache(client: TestClient) -> None:
    import io
    from unittest.mock import patch

    from PIL import Image, ImageDraw, ImageFont
    from pypdf import PdfReader

    from app.services.document_parser import DocumentParser

    img = Image.new("RGB", (1200, 400), "white")
    draw = ImageDraw.Draw(img)
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 48)
    draw.text((60, 80), "Chapter 1 Scanned Reading Test", fill="black", font=font)
    draw.text((60, 180), "Hello HuiYi OCR 2026", fill="black", font=font)
    buf = io.BytesIO()
    img.save(buf, "PDF", resolution=150.0)
    pdf_bytes = buf.getvalue()

    assert (PdfReader(io.BytesIO(pdf_bytes)).pages[0].extract_text() or "") == ""

    user_id = _register_and_get_user_id(client, "ocr_reader")
    encoded = base64.b64encode(pdf_bytes).decode("ascii")
    upload_resp = client.post(
        "/api/upload",
        json={
            "user_id": user_id,
            "filename": "scanned_book.pdf",
            "content": encoded,
            "author": "Scan Author",
        },
    )
    assert upload_resp.status_code == 200
    book_id = upload_resp.json()["book_id"]

    with patch.object(
        DocumentParser,
        "extract_text_and_toc",
        wraps=DocumentParser.extract_text_and_toc,
    ) as spy_extract:
        first_resp = client.get(f"/api/book_content?book_id={book_id}")
        assert first_resp.status_code == 200
        first_data = first_resp.json()
        assert spy_extract.call_count == 1
        assert "Scanned" in first_data["content"]
        assert "HuiYi" in first_data["content"]
        assert "OCR" in first_data["content"]
        assert any("Chapter 1" in item["title"] for item in first_data["toc"])

        second_resp = client.get(f"/api/book_content?book_id={book_id}")
        assert second_resp.status_code == 200
        assert second_resp.json()["content"] == first_data["content"]
        assert second_resp.json()["toc"] == first_data["toc"]
        assert spy_extract.call_count == 1

    meta_resp = client.get(f"/api/book_metadata/{book_id}")
    assert meta_resp.status_code == 200
    assert meta_resp.json()["metadata"]["ocr_available"] is True
