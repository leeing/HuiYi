from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from app.models.models import Book, Highlight


def _mock_httpx_client(
    response: httpx.Response | None = None,
    error: Exception | None = None,
    side_effect: Any = None,
) -> tuple[MagicMock, AsyncMock]:
    mock_post = AsyncMock()
    if side_effect is not None:
        mock_post.side_effect = side_effect
    elif error is not None:
        mock_post.side_effect = error
    elif response is not None:
        mock_post.return_value = response

    mock_client = MagicMock()
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=None)
    mock_client.post = mock_post
    return mock_client, mock_post


def _make_ok_response(url: str, content: str) -> httpx.Response:
    return httpx.Response(
        200,
        json={"choices": [{"message": {"content": content}}]},
        request=httpx.Request("POST", url),
    )


def test_chat_returns_ai_response(client: TestClient) -> None:
    with patch(
        "app.api.routes.chat.get_chat_response",
        new=AsyncMock(return_value="这是模拟的 AI 回复。"),
    ):
        resp = client.post(
            "/api/chat",
            json={"message": "你好，帮我解释一下这段文字"},
        )
    assert resp.status_code == 200
    assert resp.json() == {"response": "这是模拟的 AI 回复。"}


def test_chat_with_user_id_and_context(client: TestClient) -> None:
    with patch(
        "app.api.routes.chat.get_chat_response",
        new=AsyncMock(return_value="结合上下文的回复。"),
    ) as mock_fn:
        resp = client.post(
            "/api/chat",
            json={
                "message": "这句话什么意思",
                "user_id": "some-user-id",
                "book_context": "第一章 开始\n\n这是书的内容片段。",
            },
        )
    assert resp.status_code == 200
    assert resp.json()["response"] == "结合上下文的回复。"
    mock_fn.assert_awaited_once()
    call_kwargs = mock_fn.call_args.kwargs
    assert call_kwargs["message"] == "这句话什么意思"
    assert call_kwargs["user_id"] == "some-user-id"
    assert "第一章" in call_kwargs["book_context"]


def test_chat_empty_message_still_calls_service(client: TestClient) -> None:
    with patch(
        "app.api.routes.chat.get_chat_response",
        new=AsyncMock(return_value="空消息回复。"),
    ):
        resp = client.post("/api/chat", json={"message": ""})
    assert resp.status_code == 200


def test_chat_missing_message_returns_422(client: TestClient) -> None:
    resp = client.post("/api/chat", json={})
    assert resp.status_code == 422


def test_chat_multiturn_sessions_crud(
    client: TestClient,
    session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "DASHSCOPE_API_KEY", "sk-dash-12345678")
    user_id = "reader-1"
    book = Book(user_id=user_id, title="三体", author="刘慈欣", filepath="santi.txt")
    session.add(book)
    session.commit()
    session.refresh(book)
    session.add(
        Highlight(
            user_id=user_id,
            book_id=book.id,
            selected_text="给岁月以文明，而不是给文明以岁月。",
            note="大史名言",
        )
    )
    session.commit()

    calls: list[dict[str, Any]] = []

    async def fake_post(
        url: str, json: dict[str, Any], headers: dict[str, str]
    ) -> httpx.Response:
        calls.append({"url": url, "json": json, "headers": headers})
        return _make_ok_response(url, f"AI第{len(calls)}轮回复")

    mock_client, _ = _mock_httpx_client(side_effect=fake_post)
    with patch("app.services.chat_service.httpx.AsyncClient", return_value=mock_client):
        r1 = client.post(
            "/api/chat",
            json={
                "user_id": user_id,
                "book_id": book.id,
                "selected_text": "不要回答！不要回答！",
                "message": "这句警告有什么深意？",
            },
        )
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1["response"] == "AI第1轮回复"
        sid1 = d1["session_id"]
        assert sid1
        assert d1["message_id"]
        assert "给岁月以文明" in calls[0]["json"]["messages"][0]["content"]

        # Follow-up in same session
        r2 = client.post(
            "/api/chat",
            json={
                "user_id": user_id,
                "session_id": sid1,
                "message": "叶文洁为什么还是回答了？",
            },
        )
        assert r2.status_code == 200
        assert r2.json()["session_id"] == sid1
        assert len(calls[1]["json"]["messages"]) == 4

        # Second session without book_id
        r3 = client.post(
            "/api/chat",
            json={
                "user_id": user_id,
                "message": "推荐几本类似的科幻小说",
            },
        )
        assert r3.status_code == 200
        sid2 = r3.json()["session_id"]
        assert sid2 != sid1

    # List sessions (newest updated_at first)
    list_resp = client.get("/api/chat/sessions", params={"user_id": user_id})
    assert list_resp.status_code == 200
    sessions = list_resp.json()["sessions"]
    assert len(sessions) == 2
    assert sessions[0]["id"] == sid2
    assert sessions[0]["message_count"] == 2
    assert sessions[0]["book_title"] is None
    assert sessions[1]["id"] == sid1
    assert sessions[1]["book_title"] == "三体"
    assert sessions[1]["message_count"] == 4
    assert sessions[1]["title"] == "不要回答！不要回答！"

    # Filter by book_id
    filtered = client.get(
        "/api/chat/sessions", params={"user_id": user_id, "book_id": book.id}
    )
    assert filtered.status_code == 200
    assert [s["id"] for s in filtered.json()["sessions"]] == [sid1]

    # Get messages in chronological asc order
    msgs_resp = client.get(f"/api/chat/sessions/{sid1}/messages")
    assert msgs_resp.status_code == 200
    msgs_data = msgs_resp.json()
    assert msgs_data["session_id"] == sid1
    assert msgs_data["book_id"] == book.id
    msgs = msgs_data["messages"]
    assert [m["role"] for m in msgs] == ["user", "assistant", "user", "assistant"]
    assert msgs[0]["selected_text"] == "不要回答！不要回答！"
    assert msgs[0]["content"] == "这句警告有什么深意？"
    assert msgs[1]["content"] == "AI第1轮回复"

    # Delete session and verify messages cascade deleted
    del_resp = client.delete(f"/api/chat/sessions/{sid1}")
    assert del_resp.status_code == 200
    assert del_resp.json() == {"message": "Delete successful"}
    assert client.get(f"/api/chat/sessions/{sid1}/messages").status_code == 404
    assert client.delete(f"/api/chat/sessions/{sid1}").status_code == 404


def test_llm_config_get_put_masking_and_custom_provider(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "DASHSCOPE_API_KEY", "sk-server-default-9999")
    user_id = "cfg-user"

    # Default GET
    g0 = client.get("/api/llm_config", params={"user_id": user_id})
    assert g0.status_code == 200
    d0 = g0.json()
    assert d0["provider"] == "dashscope"
    assert d0["has_api_key"] is False
    assert d0["api_key_masked"] == ""
    assert d0["has_server_default_key"] is True
    assert "api_key" not in d0
    assert len(d0["providers"]) == 6
    assert len(d0["personas"]) == 5

    # Save DeepSeek with secret key
    p1 = client.put(
        "/api/llm_config",
        json={
            "user_id": user_id,
            "provider": "deepseek",
            "api_key": "sk-secret-deepseek-5678",
            "model": "deepseek-reasoner",
            "persona": "sharp_critic",
        },
    )
    assert p1.status_code == 200
    d1 = p1.json()
    assert "api_key" not in d1
    assert d1["provider"] == "deepseek"
    assert d1["has_api_key"] is True
    assert d1["api_key_masked"] == "sk-****5678"
    assert d1["model"] == "deepseek-reasoner"
    assert d1["persona"] == "sharp_critic"

    # Chat uses saved DeepSeek endpoint and persona
    url = "https://api.deepseek.com/v1/chat/completions"
    mock_client, mock_post = _mock_httpx_client(_make_ok_response(url, "犀利回复"))
    with patch("app.services.chat_service.httpx.AsyncClient", return_value=mock_client):
        chat_resp = client.post(
            "/api/chat", json={"user_id": user_id, "message": "评价这本书"}
        )
    assert chat_resp.status_code == 200
    assert chat_resp.json()["response"] == "犀利回复"
    assert mock_post.call_args.args[0] == url
    assert mock_post.call_args.kwargs["json"]["model"] == "deepseek-reasoner"
    assert (
        mock_post.call_args.kwargs["headers"]["Authorization"]
        == "Bearer sk-secret-deepseek-5678"
    )
    assert "书评人" in mock_post.call_args.kwargs["json"]["messages"][0]["content"]

    # Update with api_key=None preserves existing key
    p2 = client.put(
        "/api/llm_config",
        json={
            "user_id": user_id,
            "provider": "deepseek",
            "api_key": None,
            "model": "deepseek-chat",
            "persona": "custom",
            "custom_system_prompt": "你是苏东坡式的读书伙伴。",
        },
    )
    assert p2.status_code == 200
    assert p2.json()["has_api_key"] is True
    assert p2.json()["api_key_masked"] == "sk-****5678"
    assert p2.json()["persona"] == "custom"

    # Update with api_key="" clears existing key
    p3 = client.put(
        "/api/llm_config",
        json={
            "user_id": user_id,
            "provider": "ollama",
            "api_key": "",
        },
    )
    assert p3.status_code == 200
    assert p3.json()["provider"] == "ollama"
    assert p3.json()["has_api_key"] is False
    assert p3.json()["api_key_masked"] == ""

    # Invalid provider / persona return 400
    bad_provider = client.put(
        "/api/llm_config", json={"user_id": user_id, "provider": "unknown_llm"}
    )
    assert bad_provider.status_code == 400
    bad_persona = client.put(
        "/api/llm_config",
        json={"user_id": user_id, "provider": "ollama", "persona": "pirate"},
    )
    assert bad_persona.status_code == 400


def test_llm_config_test_endpoint(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "DASHSCOPE_API_KEY", "")
    user_id = "test-conn-user"

    # Missing key -> ok=False, 200 (not 500)
    r_missing = client.post(
        "/api/llm_config/test",
        json={"user_id": user_id, "provider": "openai"},
    )
    assert r_missing.status_code == 200
    assert r_missing.json()["ok"] is False
    assert "API Key" in r_missing.json()["message"]

    # Custom missing base_url -> ok=False
    r_no_url = client.post(
        "/api/llm_config/test",
        json={"user_id": user_id, "provider": "custom", "base_url": ""},
    )
    assert r_no_url.status_code == 200
    assert r_no_url.json()["ok"] is False
    assert "Base URL" in r_no_url.json()["message"]

    # Save OpenAI key, then test same provider with api_key=None (reuses saved key)
    client.put(
        "/api/llm_config",
        json={
            "user_id": user_id,
            "provider": "openai",
            "api_key": "sk-openai-saved-1234",
        },
    )
    openai_url = "https://api.openai.com/v1/chat/completions"
    mock_ok, mock_post_ok = _mock_httpx_client(_make_ok_response(openai_url, "OK"))
    with patch("app.services.chat_service.httpx.AsyncClient", return_value=mock_ok):
        r_ok = client.post("/api/llm_config/test", json={"user_id": user_id})
    assert r_ok.status_code == 200
    d_ok = r_ok.json()
    assert d_ok["ok"] is True
    assert d_ok["message"] == "OK"
    assert d_ok["model"] == "gpt-4o-mini"
    assert d_ok["latency_ms"] >= 0
    assert (
        mock_post_ok.call_args.kwargs["headers"]["Authorization"]
        == "Bearer sk-openai-saved-1234"
    )
    assert mock_post_ok.call_args.kwargs["json"]["messages"][0]["content"] == "请回复OK"

    # Switching provider to deepseek without inline key must NOT leak OpenAI key
    r_switch = client.post(
        "/api/llm_config/test",
        json={"user_id": user_id, "provider": "deepseek"},
    )
    assert r_switch.status_code == 200
    assert r_switch.json()["ok"] is False

    # Ollama without key succeeds without Authorization header
    ollama_url = "http://localhost:11434/v1/chat/completions"
    mock_ol, mock_post_ol = _mock_httpx_client(_make_ok_response(ollama_url, "OK"))
    with patch("app.services.chat_service.httpx.AsyncClient", return_value=mock_ol):
        r_ol = client.post(
            "/api/llm_config/test",
            json={"user_id": user_id, "provider": "ollama"},
        )
    assert r_ol.status_code == 200
    assert r_ol.json()["ok"] is True
    assert "Authorization" not in mock_post_ol.call_args.kwargs["headers"]

    # Auth failure (401) -> ok=False, never 500
    err_401 = httpx.Response(
        401,
        json={"error": {"message": "Incorrect API key"}},
        request=httpx.Request("POST", openai_url),
    )
    mock_401, _ = _mock_httpx_client(
        error=httpx.HTTPStatusError("401", request=err_401.request, response=err_401)
    )
    with patch("app.services.chat_service.httpx.AsyncClient", return_value=mock_401):
        r_401 = client.post(
            "/api/llm_config/test",
            json={
                "user_id": user_id,
                "provider": "openai",
                "api_key": "sk-bad-key-0000",
            },
        )
    assert r_401.status_code == 200
    assert r_401.json()["ok"] is False
    assert "401" in r_401.json()["message"]
    assert "Incorrect API key" in r_401.json()["message"]

    # Connection error -> ok=False, never 500
    mock_conn, _ = _mock_httpx_client(
        error=httpx.ConnectError("refused", request=httpx.Request("POST", ollama_url))
    )
    with patch("app.services.chat_service.httpx.AsyncClient", return_value=mock_conn):
        r_conn = client.post(
            "/api/llm_config/test",
            json={"user_id": user_id, "provider": "ollama"},
        )
    assert r_conn.status_code == 200
    assert r_conn.json()["ok"] is False
    assert "连接失败" in r_conn.json()["message"]
