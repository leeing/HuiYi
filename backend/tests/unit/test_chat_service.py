from datetime import UTC, datetime, timedelta
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
from sqlmodel import Session, select

from app.core.config import settings
from app.models.models import Book, ChatMessage, ChatSession, Highlight, UserLLMConfig
from app.services.chat_service import (
    build_system_prompt,
    call_dashscope,
    call_openai_compatible,
    get_chat_response,
    mask_api_key,
    normalize_chat_completions_url,
    resolve_llm_config,
)

BOOKS = [("红楼梦", "曹雪芹"), ("长安的荔枝", "马伯庸")]


def _mock_httpx_client(
    response: httpx.Response | None = None,
    error: Exception | None = None,
) -> tuple[MagicMock, AsyncMock]:
    mock_post = AsyncMock()
    if error is not None:
        mock_post.side_effect = error
    elif response is not None:
        mock_post.return_value = response

    mock_client = MagicMock()
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=None)
    mock_client.post = mock_post
    return mock_client, mock_post


def _make_ok_response(url: str, content: str = "模拟回复") -> httpx.Response:
    request = httpx.Request("POST", url)
    return httpx.Response(
        200,
        json={"choices": [{"message": {"content": content}}]},
        request=request,
    )


def test_build_system_prompt_contains_base() -> None:
    prompt = build_system_prompt(books=[], book_context="")
    assert "会意" in prompt


def test_build_system_prompt_includes_book_list() -> None:
    prompt = build_system_prompt(books=BOOKS, book_context="")
    assert "红楼梦" in prompt
    assert "曹雪芹" in prompt


def test_build_system_prompt_includes_book_context() -> None:
    ctx = "宝玉见黛玉哭泣，心中难受。"
    prompt = build_system_prompt(books=[], book_context=ctx)
    assert ctx in prompt


def test_build_system_prompt_truncates_long_context() -> None:
    long_ctx = "x" * 10000
    prompt = build_system_prompt(books=[], book_context=long_ctx)
    # context is capped at 5000 chars
    assert len(prompt) < 8000


def test_build_system_prompt_two_positional_args() -> None:
    prompt = build_system_prompt(BOOKS, "正文片段")
    assert "红楼梦" in prompt
    assert "正文片段" in prompt


def test_build_system_prompt_includes_highlights_capped_at_ten() -> None:
    highlights = [
        (f"摘录内容{i}", f"我的批注{i}" if i % 2 == 0 else "") for i in range(15)
    ]
    prompt = build_system_prompt(books=[], book_context="", highlights=highlights)
    assert "摘录内容0" in prompt
    assert "我的批注0" in prompt
    assert "摘录内容9" in prompt
    assert "摘录内容10" not in prompt


def test_build_system_prompt_personas() -> None:
    critic = build_system_prompt([], "", persona="sharp_critic")
    scholar = build_system_prompt([], "", persona="scholar")
    socratic = build_system_prompt([], "", persona="socratic")
    custom = build_system_prompt(
        [],
        "",
        persona="custom",
        custom_system_prompt="你是一位古籍校勘专家。",
    )
    blank_custom = build_system_prompt(
        [], "", persona="custom", custom_system_prompt="   "
    )
    assert "书评人" in critic
    assert "学术导师" in scholar
    assert "苏格拉底" in socratic
    assert "古籍校勘专家" in custom
    assert "知心阅读书友" in blank_custom


def test_mask_api_key() -> None:
    assert mask_api_key("") == ""
    assert mask_api_key("   ") == ""
    assert mask_api_key("short") == "****"
    assert mask_api_key("12345678") == "****"
    assert mask_api_key("sk-abcdef1234") == "sk-****1234"
    assert mask_api_key("mysecretkey9876") == "mys****9876"


def test_normalize_chat_completions_url() -> None:
    assert normalize_chat_completions_url("") == ""
    assert normalize_chat_completions_url("   ") == ""
    assert (
        normalize_chat_completions_url("https://api.deepseek.com/v1")
        == "https://api.deepseek.com/v1/chat/completions"
    )
    assert (
        normalize_chat_completions_url("https://api.deepseek.com/v1/")
        == "https://api.deepseek.com/v1/chat/completions"
    )
    assert (
        normalize_chat_completions_url(
            "  https://api.openai.com/v1/chat/completions/  "
        )
        == "https://api.openai.com/v1/chat/completions"
    )
    assert (
        normalize_chat_completions_url("http://localhost:11434/v1")
        == "http://localhost:11434/v1/chat/completions"
    )


def test_resolve_llm_config_precedence(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "DASHSCOPE_API_KEY", "sk-server-9999")

    # No config -> server DashScope
    r_default = resolve_llm_config(None)
    assert r_default.provider == "dashscope"
    assert r_default.api_key == "sk-server-9999"
    assert r_default.model == "qwen-flash-character"
    assert r_default.url == (
        "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions"
    )

    # User DeepSeek with key -> fills preset url and model
    deepseek_cfg = UserLLMConfig(
        user_id="u1",
        provider="deepseek",
        api_key="sk-deepseek-1234",
        persona="sharp_critic",
    )
    r_ds = resolve_llm_config(deepseek_cfg)
    assert r_ds.provider == "deepseek"
    assert r_ds.url == "https://api.deepseek.com/v1/chat/completions"
    assert r_ds.model == "deepseek-chat"
    assert r_ds.api_key == "sk-deepseek-1234"
    assert r_ds.requires_api_key is True
    assert r_ds.persona == "sharp_critic"

    # User Ollama without api_key -> qualifies
    ollama_cfg = UserLLMConfig(user_id="u1", provider="ollama", api_key="")
    r_ollama = resolve_llm_config(ollama_cfg)
    assert r_ollama.provider == "ollama"
    assert r_ollama.url == "http://localhost:11434/v1/chat/completions"
    assert r_ollama.model == "qwen2.5:7b"
    assert r_ollama.requires_api_key is False

    # User custom with base_url and no api_key -> qualifies
    custom_cfg = UserLLMConfig(
        user_id="u1",
        provider="custom",
        base_url="http://127.0.0.1:8080/v1/",
        model="local-qwen",
        api_key="",
    )
    r_custom = resolve_llm_config(custom_cfg)
    assert r_custom.provider == "custom"
    assert r_custom.url == "http://127.0.0.1:8080/v1/chat/completions"
    assert r_custom.model == "local-qwen"
    assert r_custom.requires_api_key is False

    # Persona-only dashscope config -> fallback server key, keep persona
    persona_only_cfg = UserLLMConfig(
        user_id="u1",
        provider="dashscope",
        api_key="",
        persona="socratic",
        custom_system_prompt="custom note",
    )
    r_fallback = resolve_llm_config(persona_only_cfg)
    assert r_fallback.provider == "dashscope"
    assert r_fallback.api_key == "sk-server-9999"
    assert r_fallback.persona == "socratic"
    assert r_fallback.custom_system_prompt == "custom note"


async def test_call_dashscope_missing_key_message(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "DASHSCOPE_API_KEY", "")
    result = await call_dashscope("你好", "系统提示词")
    assert "DASHSCOPE_API_KEY" in result
    assert "我的 → AI 模型设置" in result


async def test_call_openai_compatible_ollama_and_errors() -> None:
    url = "http://localhost:11434/v1/chat/completions"
    mock_client, mock_post = _mock_httpx_client(_make_ok_response(url, "本地模型回复"))
    with patch("app.services.chat_service.httpx.AsyncClient", return_value=mock_client):
        result = await call_openai_compatible(
            url="http://localhost:11434/v1",
            api_key="",
            model="qwen2.5:7b",
            messages=[{"role": "user", "content": "hi"}],
            requires_api_key=False,
        )
    assert result == "本地模型回复"
    sent_headers = mock_post.call_args.kwargs["headers"]
    assert "Authorization" not in sent_headers

    # Missing URL
    no_url = await call_openai_compatible(
        url="",
        api_key="",
        model="m",
        messages=[],
        requires_api_key=False,
    )
    assert "Base URL" in no_url

    # HTTP error
    err_resp = httpx.Response(401, request=httpx.Request("POST", url))
    mock_err_client, _ = _mock_httpx_client(
        error=httpx.HTTPStatusError("401", request=err_resp.request, response=err_resp)
    )
    with patch(
        "app.services.chat_service.httpx.AsyncClient", return_value=mock_err_client
    ):
        err_result = await call_openai_compatible(
            url=url,
            api_key="sk-123456789",
            model="m",
            messages=[{"role": "user", "content": "hi"}],
        )
    assert "401" in err_result

    # Connection error
    mock_conn_client, _ = _mock_httpx_client(
        error=httpx.ConnectError("refused", request=httpx.Request("POST", url))
    )
    with patch(
        "app.services.chat_service.httpx.AsyncClient", return_value=mock_conn_client
    ):
        conn_result = await call_openai_compatible(
            url=url,
            api_key="sk-123456789",
            model="m",
            messages=[{"role": "user", "content": "hi"}],
        )
    assert "连接中断" in conn_result

    # Unexpected JSON structure
    bad_resp = httpx.Response(
        200, json={"unexpected": True}, request=httpx.Request("POST", url)
    )
    mock_bad_client, _ = _mock_httpx_client(bad_resp)
    with patch(
        "app.services.chat_service.httpx.AsyncClient", return_value=mock_bad_client
    ):
        bad_result = await call_openai_compatible(
            url=url,
            api_key="sk-123456789",
            model="m",
            messages=[{"role": "user", "content": "hi"}],
        )
    assert "返回结构异常" in bad_result


async def test_get_chat_response_anonymous_does_not_persist(session: Session) -> None:
    with patch(
        "app.services.chat_service.call_dashscope",
        new=AsyncMock(return_value="匿名回复"),
    ) as mock_dashscope:
        reply = await get_chat_response("你好", "", "书本片段", session)
    assert reply == "匿名回复"
    mock_dashscope.assert_awaited_once()
    assert session.exec(select(ChatSession)).all() == []


async def test_get_chat_response_multiturn_highlights_and_history_cap(
    session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "DASHSCOPE_API_KEY", "sk-test-12345678")
    user_id = "user-1"
    book1 = Book(user_id=user_id, title="红楼梦", author="曹雪芹", filepath="a.txt")
    book2 = Book(user_id=user_id, title="呐喊", author="鲁迅", filepath="b.txt")
    session.add(book1)
    session.add(book2)
    session.commit()
    session.refresh(book1)
    session.refresh(book2)

    session.add(
        Highlight(
            user_id=user_id,
            book_id=book1.id,
            selected_text="满纸荒唐言，一把辛酸泪。",
            note="开篇定调",
        )
    )
    session.add(
        Highlight(
            user_id=user_id,
            book_id=book2.id,
            selected_text="不在沉默中爆发。",
            note="另一本书的高亮",
        )
    )
    session.commit()

    captured_payloads: list[dict[str, Any]] = []

    async def fake_post(url: str, json: dict[str, Any], headers: dict[str, str]) -> Any:
        captured_payloads.append(json)
        return _make_ok_response(url, f"第{len(captured_payloads)}次回复")

    mock_client = MagicMock()
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=None)
    mock_client.post = AsyncMock(side_effect=fake_post)

    with patch("app.services.chat_service.httpx.AsyncClient", return_value=mock_client):
        meta1: dict[str, str | None] = {}
        long_quote = "这是一段非常非常非常非常非常非常非常非常非常长的划线引用内容。"
        reply1 = await get_chat_response(
            message="请解读",
            user_id=user_id,
            book_context="",
            session=session,
            book_id=book1.id,
            selected_text=long_quote,
            meta=meta1,
        )
        assert reply1 == "第1次回复"
        sid = meta1["session_id"]
        assert sid is not None
        assert meta1["message_id"] is not None

        chat_sess = session.get(ChatSession, sid)
        assert chat_sess is not None
        assert chat_sess.title.endswith("…")
        assert len(chat_sess.title) == 25

        # System prompt includes book1 highlight but NOT book2 highlight
        sys1 = captured_payloads[0]["messages"][0]["content"]
        assert "满纸荒唐言" in sys1
        assert "开篇定调" in sys1
        assert "不在沉默中爆发" not in sys1
        assert long_quote in captured_payloads[0]["messages"][-1]["content"]

        # Turn 2 omits book_id -> inherits session's book_id
        meta2: dict[str, str | None] = {}
        reply2 = await get_chat_response(
            message="再讲讲后续",
            user_id=user_id,
            book_context="",
            session=session,
            session_id=sid,
            meta=meta2,
        )
        assert reply2 == "第2次回复"
        assert meta2["session_id"] == sid
        msgs2 = captured_payloads[1]["messages"]
        assert len(msgs2) == 4  # system + user1 + assistant1 + user2
        assert msgs2[1]["role"] == "user"
        assert msgs2[2] == {"role": "assistant", "content": "第1次回复"}
        assert msgs2[3] == {"role": "user", "content": "再讲讲后续"}
        assert "满纸荒唐言" in msgs2[0]["content"]

        # Seed 22 extra messages (total 26 messages) and verify cap of 20 history msgs
        base_time = datetime.now(UTC) + timedelta(seconds=1)
        for i in range(22):
            session.add(
                ChatMessage(
                    session_id=sid,
                    role="user" if i % 2 == 0 else "assistant",
                    content=f"历史消息-{i}",
                    created_at=base_time + timedelta(milliseconds=i),
                )
            )
        session.commit()

        await get_chat_response(
            message="最新问题",
            user_id=user_id,
            book_context="",
            session=session,
            session_id=sid,
        )
        msgs3 = captured_payloads[2]["messages"]
        assert len(msgs3) == 22  # 1 system + 20 history + 1 current user
        assert msgs3[1]["content"] == "历史消息-2"
        assert msgs3[-2]["content"] == "历史消息-21"
        assert msgs3[-1]["content"] == "最新问题"


async def test_get_chat_response_cross_user_session_isolated(
    session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "DASHSCOPE_API_KEY", "sk-test-12345678")
    other_session = ChatSession(user_id="other-user", title="他人对话")
    session.add(other_session)
    session.commit()
    session.refresh(other_session)

    url = "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions"
    mock_client, _ = _mock_httpx_client(_make_ok_response(url, "隔离回复"))
    meta: dict[str, str | None] = {}
    with patch("app.services.chat_service.httpx.AsyncClient", return_value=mock_client):
        await get_chat_response(
            message="你好",
            user_id="my-user",
            book_context="",
            session=session,
            session_id=other_session.id,
            meta=meta,
        )
    assert meta["session_id"] is not None
    assert meta["session_id"] != other_session.id
