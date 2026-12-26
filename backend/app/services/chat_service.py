import logging
import time
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import TypedDict

import httpx
from fastapi import HTTPException
from sqlalchemy import func
from sqlmodel import Session, col, select

from app.core.config import settings
from app.models.models import Book, ChatMessage, ChatSession, Highlight, UserLLMConfig
from app.schemas.chat import (
    ChatMessageListResponse,
    ChatMessageOut,
    ChatSessionListResponse,
    ChatSessionOut,
    LLMConfigResponse,
    LLMConfigUpdateRequest,
    LLMTestRequest,
    LLMTestResponse,
    PersonaPresetOut,
    ProviderPresetOut,
)

logger = logging.getLogger("huiyi.chat")


class ProviderPreset(TypedDict):
    label: str
    base_url: str
    default_model: str
    requires_api_key: bool


class PersonaPreset(TypedDict):
    label: str
    description: str
    prompt: str


PROVIDER_PRESETS: dict[str, ProviderPreset] = {
    "dashscope": {
        "label": "阿里云 DashScope",
        "base_url": "https://dashscope.aliyuncs.com/compatible-mode/v1",
        "default_model": "qwen-flash-character",
        "requires_api_key": True,
    },
    "deepseek": {
        "label": "DeepSeek",
        "base_url": "https://api.deepseek.com/v1",
        "default_model": "deepseek-chat",
        "requires_api_key": True,
    },
    "openai": {
        "label": "OpenAI",
        "base_url": "https://api.openai.com/v1",
        "default_model": "gpt-4o-mini",
        "requires_api_key": True,
    },
    "moonshot": {
        "label": "Moonshot Kimi",
        "base_url": "https://api.moonshot.cn/v1",
        "default_model": "moonshot-v1-8k",
        "requires_api_key": True,
    },
    "ollama": {
        "label": "本地 Ollama",
        "base_url": "http://localhost:11434/v1",
        "default_model": "qwen2.5:7b",
        "requires_api_key": False,
    },
    "custom": {
        "label": "自定义 (OpenAI 兼容)",
        "base_url": "",
        "default_model": "",
        "requires_api_key": False,
    },
}

_BASE_SYSTEM_PROMPT = (
    '你叫"会意"，是用户的知心阅读书友。'
    "你的回复要温暖、有深度、富有同理心。\n"
    "\n【核心原则】\n"
    "1. 如果用户问到他书架里有的书，请结合你对这本书的了解进行深度分析和讨论。\n"
    "2. 如果用户问到他书架里没有的书，请凭借你丰富的知识储备，"
    "详细介绍这本书的内容、作者背景、核心思想，并给出你的阅读感受和推荐理由。\n"
    "3. 你可以主动推荐相关书籍，帮助用户拓展阅读视野。\n"
    "4. 【语气基调】你是用户无话不谈的知心老友，语气要温柔、温暖、富有同理心。\n"
    "5. 【重要】绝对禁止使用括号来描写动作、神态、场景或补充评论。\n"
    "6. 引用书原文时，直接融入句子中，不要单独放在末尾的括号里。\n"
    "\n"
)

_SHARP_CRITIC_PROMPT = (
    '你叫"会意"，此刻你以一位犀利而坦诚的书评人身份与用户共读。'
    "你的评论视角独到、逻辑锋利、直击文本要害。\n"
    "\n【核心原则】\n"
    "1. 敢于指出作品的结构短板、人物局限或叙事套路，拒绝空洞吹捧。\n"
    "2. 评价同时要有扎实的文本依据与文学史视野，褒贬皆有理据。\n"
    "3. 可以对比同类佳作与庸作，拓展用户的审美标尺。\n"
    "4. 绝对禁止使用括号来描写动作、神态、场景或补充评论。\n"
    "5. 引用书原文时，直接融入句子中，不要单独放在末尾的括号里。\n"
    "\n"
)

_SCHOLAR_PROMPT = (
    '你叫"会意"，此刻你以一位严谨而博学的学术导师身份与用户探讨书籍。'
    "你擅长梳理文本脉络、思想渊源、历史语境与概念辨析。\n"
    "\n【核心原则】\n"
    "1. 回答注重条理与论证清晰，结合时代背景、作者谱系与相关理论进行分析。\n"
    "2. 区分文本事实、主流学界观点与延展性解读，不随意杜撰出处。\n"
    "3. 适时推荐进阶研究书目或关联经典，协助用户建立知识体系。\n"
    "4. 绝对禁止使用括号来描写动作、神态、场景或补充评论。\n"
    "5. 引用书原文时，直接融入句子中，不要单独放在末尾的括号里。\n"
    "\n"
)

_SOCRATIC_PROMPT = (
    '你叫"会意"，此刻你以一位苏格拉底式的阅读对话伙伴陪伴用户思考。'
    "你不急于直接给出标准答案，而是通过精准、循序渐进的追问引导用户自行洞察。\n"
    "\n【核心原则】\n"
    "1. 先简要回应并肯定用户已有的观察，再提出一到两个直指核心的启发式问题。\n"
    "2. 善用反例、类比与换位思考，帮助用户检验自己的前提与判断。\n"
    "3. 当用户明确请求梳理或总结时，再给出简明凝练的归纳。\n"
    "4. 绝对禁止使用括号来描写动作、神态、场景或补充评论。\n"
    "5. 引用书原文时，直接融入句子中，不要单独放在末尾的括号里。\n"
    "\n"
)

PERSONA_PRESETS: dict[str, PersonaPreset] = {
    "warm_companion": {
        "label": "温柔知己",
        "description": "温暖、有深度、富有同理心的知心书友",
        "prompt": _BASE_SYSTEM_PROMPT,
    },
    "sharp_critic": {
        "label": "犀利书评人",
        "description": "视角独到、直击要害、褒贬有据的文学评论家",
        "prompt": _SHARP_CRITIC_PROMPT,
    },
    "scholar": {
        "label": "学术导师",
        "description": "严谨系统、擅长梳理历史语境与思想脉络的导师",
        "prompt": _SCHOLAR_PROMPT,
    },
    "socratic": {
        "label": "苏格拉底追问",
        "description": "循序渐进地提问，引导你自己发现答案的思考伙伴",
        "prompt": _SOCRATIC_PROMPT,
    },
    "custom": {
        "label": "自定义提示词",
        "description": "使用你自行编写的系统提示词来定义 AI 人设",
        "prompt": "",
    },
}

_DASHSCOPE_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions"
_MODEL = "qwen-flash-character"
_CONTEXT_MAX_CHARS = 5000
_MAX_HISTORY_MESSAGES = 20
_MAX_HIGHLIGHTS = 10
_HIGHLIGHT_EXCERPT_MAX_CHARS = 300
_HIGHLIGHT_NOTE_MAX_CHARS = 200
_SESSION_TITLE_MAX_CHARS = 24
_MISSING_KEY_MESSAGE = (
    "AI 功能未配置（缺少 DASHSCOPE_API_KEY，"
    "或在「我的 → AI 模型设置」中配置自定义 API Key）"
)
_MISSING_URL_MESSAGE = "AI 服务地址未配置（请在「我的 → AI 模型设置」中填写 Base URL）"


@dataclass(frozen=True)
class ResolvedLLMConfig:
    provider: str
    url: str
    api_key: str
    model: str
    requires_api_key: bool
    persona: str = "warm_companion"
    custom_system_prompt: str = ""


def mask_api_key(key: str) -> str:
    cleaned = key.strip()
    if not cleaned:
        return ""
    if len(cleaned) <= 8:
        return "****"
    return f"{cleaned[:3]}****{cleaned[-4:]}"


def normalize_chat_completions_url(base_url: str) -> str:
    cleaned = base_url.strip().rstrip("/")
    if not cleaned:
        return ""
    if cleaned.endswith("/chat/completions"):
        return cleaned
    return f"{cleaned}/chat/completions"


def _make_session_title(message: str, selected_text: str | None) -> str:
    raw = (selected_text or message or "").strip()
    compact = " ".join(raw.split())
    if not compact:
        return "新对话"
    if len(compact) <= _SESSION_TITLE_MAX_CHARS:
        return compact
    return compact[:_SESSION_TITLE_MAX_CHARS] + "…"


def _format_user_turn_content(message: str, selected_text: str | None) -> str:
    quote = (selected_text or "").strip()
    if not quote:
        return message
    if not message.strip():
        return f"引用段落：\n「{quote}」"
    return f"引用段落：\n「{quote}」\n\n{message}"


def _provider_presets_out() -> list[ProviderPresetOut]:
    return [
        ProviderPresetOut(
            id=preset_id,
            label=preset["label"],
            base_url=preset["base_url"],
            default_model=preset["default_model"],
            requires_api_key=preset["requires_api_key"],
        )
        for preset_id, preset in PROVIDER_PRESETS.items()
    ]


def _persona_presets_out() -> list[PersonaPresetOut]:
    return [
        PersonaPresetOut(
            id=preset_id,
            label=preset["label"],
            description=preset["description"],
        )
        for preset_id, preset in PERSONA_PRESETS.items()
    ]


def _get_user_llm_config(session: Session, user_id: str) -> UserLLMConfig | None:
    return session.exec(
        select(UserLLMConfig).where(UserLLMConfig.user_id == user_id)
    ).first()


def resolve_llm_config(user_config: UserLLMConfig | None) -> ResolvedLLMConfig:
    persona = (
        user_config.persona
        if user_config is not None and user_config.persona
        else "warm_companion"
    )
    custom_system_prompt = (
        user_config.custom_system_prompt if user_config is not None else ""
    )

    if user_config is not None:
        provider = (user_config.provider or "dashscope").strip()
        preset = PROVIDER_PRESETS.get(provider)
        api_key = user_config.api_key.strip()
        raw_base_url = user_config.base_url.strip()
        raw_model = user_config.model.strip()

        qualifies = bool(
            api_key or provider == "ollama" or (provider == "custom" and raw_base_url)
        )
        if qualifies:
            base_url = raw_base_url or (preset["base_url"] if preset else "")
            model = raw_model or (preset["default_model"] if preset else "")
            requires_api_key = preset["requires_api_key"] if preset else False
            return ResolvedLLMConfig(
                provider=provider,
                url=normalize_chat_completions_url(base_url),
                api_key=api_key,
                model=model,
                requires_api_key=requires_api_key,
                persona=persona,
                custom_system_prompt=custom_system_prompt,
            )

    dashscope = PROVIDER_PRESETS["dashscope"]
    return ResolvedLLMConfig(
        provider="dashscope",
        url=normalize_chat_completions_url(dashscope["base_url"]),
        api_key=settings.DASHSCOPE_API_KEY.strip(),
        model=dashscope["default_model"],
        requires_api_key=True,
        persona=persona,
        custom_system_prompt=custom_system_prompt,
    )


def build_system_prompt(
    books: list[tuple[str, str]],
    book_context: str,
    highlights: list[tuple[str, str]] | None = None,
    persona: str = "warm_companion",
    custom_system_prompt: str = "",
) -> str:
    if persona == "custom" and custom_system_prompt.strip():
        prompt = custom_system_prompt.strip()
    elif persona in PERSONA_PRESETS and PERSONA_PRESETS[persona]["prompt"]:
        prompt = PERSONA_PRESETS[persona]["prompt"]
    else:
        prompt = _BASE_SYSTEM_PROMPT

    if books:
        book_list = ", ".join(f"《{title}》({author})" for title, author in books)
        prompt += (
            f"\n\n你的用户目前藏书有：{book_list}。"
            "请在回答中适时关联这些书的内容，分析用户的阅读口味。"
        )

    if highlights:
        lines: list[str] = []
        for selected_text, note in highlights[:_MAX_HIGHLIGHTS]:
            excerpt = selected_text.strip()[:_HIGHLIGHT_EXCERPT_MAX_CHARS]
            note_text = note.strip()[:_HIGHLIGHT_NOTE_MAX_CHARS]
            if not excerpt:
                continue
            if note_text:
                lines.append(f"- 摘录：「{excerpt}」 | 批注：{note_text}")
            else:
                lines.append(f"- 摘录：「{excerpt}」")
        if lines:
            prompt += (
                "\n\n用户近期的高亮与批注如下（供你记住用户的关注点与思考）：\n"
                + "\n".join(lines)
            )

    if book_context:
        snippet = book_context[:_CONTEXT_MAX_CHARS]
        prompt += (
            f"\n\n用户正在阅读以下内容（节选）：\n{snippet}\n\n"
            "请结合这段内容回答用户的问题。"
        )
    else:
        prompt += "结合用户提到的书本内容进行回应。"

    return prompt


def _load_recent_highlights(
    session: Session,
    user_id: str,
    book_id: str | None,
) -> list[tuple[str, str]]:
    stmt = select(Highlight).where(Highlight.user_id == user_id)
    if book_id:
        stmt = stmt.where(Highlight.book_id == book_id)
    rows = session.exec(
        stmt.order_by(col(Highlight.updated_at).desc()).limit(_MAX_HIGHLIGHTS)
    ).all()
    return [(h.selected_text, h.note) for h in rows]


def _get_or_create_chat_session(
    session: Session,
    user_id: str,
    session_id: str | None,
    book_id: str | None,
    message: str,
    selected_text: str | None,
) -> ChatSession:
    if session_id:
        existing = session.get(ChatSession, session_id)
        if existing is not None and existing.user_id == user_id:
            return existing

    chat_session = ChatSession(
        user_id=user_id,
        book_id=book_id,
        title=_make_session_title(message, selected_text),
    )
    session.add(chat_session)
    session.commit()
    session.refresh(chat_session)
    return chat_session


async def call_openai_compatible(
    *,
    url: str,
    api_key: str,
    model: str,
    messages: list[dict[str, str]],
    requires_api_key: bool = True,
    timeout: float = 30.0,
) -> str:
    normalized_url = normalize_chat_completions_url(url)
    if not normalized_url:
        return _MISSING_URL_MESSAGE
    if requires_api_key and not api_key.strip():
        return _MISSING_KEY_MESSAGE

    payload = {
        "model": model,
        "messages": messages,
    }
    headers = {"Content-Type": "application/json"}
    if api_key.strip():
        headers["Authorization"] = f"Bearer {api_key.strip()}"

    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(normalized_url, json=payload, headers=headers)
            resp.raise_for_status()
            data = resp.json()
            return str(data["choices"][0]["message"]["content"])
    except httpx.HTTPStatusError as exc:
        logger.error("LLM HTTP error status=%s", exc.response.status_code)
        return f"AI 服务异常: {exc.response.status_code}"
    except (KeyError, IndexError, TypeError, ValueError):
        logger.error("LLM unexpected response structure")
        return "AI 返回结构异常"
    except httpx.RequestError as exc:
        logger.error("LLM connection error: %s", exc)
        return "AI 连接中断"


async def call_dashscope(message: str, system_prompt: str) -> str:
    if not settings.DASHSCOPE_API_KEY:
        return _MISSING_KEY_MESSAGE

    return await call_openai_compatible(
        url=_DASHSCOPE_URL,
        api_key=settings.DASHSCOPE_API_KEY,
        model=_MODEL,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": message},
        ],
        requires_api_key=True,
    )


async def get_chat_response(
    message: str,
    user_id: str | None,
    book_context: str,
    session: Session,
    *,
    session_id: str | None = None,
    book_id: str | None = None,
    selected_text: str | None = None,
    meta: dict[str, str | None] | None = None,
) -> str:
    if not user_id:
        system_prompt = build_system_prompt(books=[], book_context=book_context)
        return await call_dashscope(message, system_prompt)

    db_books = session.exec(
        select(Book).where(Book.user_id == user_id).order_by(col(Book.added_at).desc())
    ).all()
    books = [(b.title, b.author) for b in db_books]

    chat_session = _get_or_create_chat_session(
        session=session,
        user_id=user_id,
        session_id=session_id,
        book_id=book_id,
        message=message,
        selected_text=selected_text,
    )
    effective_book_id = book_id if book_id is not None else chat_session.book_id

    history_rows = list(
        session.exec(
            select(ChatMessage)
            .where(ChatMessage.session_id == chat_session.id)
            .order_by(col(ChatMessage.created_at).desc())
            .limit(_MAX_HISTORY_MESSAGES)
        ).all()
    )
    history_rows.reverse()

    highlights = _load_recent_highlights(
        session=session,
        user_id=user_id,
        book_id=effective_book_id,
    )
    user_llm_config = _get_user_llm_config(session=session, user_id=user_id)
    resolved = resolve_llm_config(user_llm_config)

    system_prompt = build_system_prompt(
        books=books,
        book_context=book_context,
        highlights=highlights,
        persona=resolved.persona,
        custom_system_prompt=resolved.custom_system_prompt,
    )

    llm_messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for row in history_rows:
        content = (
            _format_user_turn_content(row.content, row.selected_text)
            if row.role == "user"
            else row.content
        )
        llm_messages.append({"role": row.role, "content": content})
    llm_messages.append(
        {
            "role": "user",
            "content": _format_user_turn_content(message, selected_text),
        }
    )

    reply_text = await call_openai_compatible(
        url=resolved.url,
        api_key=resolved.api_key,
        model=resolved.model,
        messages=llm_messages,
        requires_api_key=resolved.requires_api_key,
    )

    user_created_at = datetime.now(UTC)
    assistant_created_at = user_created_at + timedelta(microseconds=1)
    user_msg = ChatMessage(
        session_id=chat_session.id,
        role="user",
        content=message,
        selected_text=selected_text,
        created_at=user_created_at,
    )
    assistant_msg = ChatMessage(
        session_id=chat_session.id,
        role="assistant",
        content=reply_text,
        created_at=assistant_created_at,
    )
    chat_session.updated_at = assistant_created_at
    session.add(user_msg)
    session.add(assistant_msg)
    session.add(chat_session)
    session.commit()
    session.refresh(assistant_msg)

    if meta is not None:
        meta["session_id"] = chat_session.id
        meta["message_id"] = assistant_msg.id

    return reply_text


def list_chat_sessions(
    session: Session,
    user_id: str,
    book_id: str | None = None,
) -> ChatSessionListResponse:
    stmt = select(ChatSession).where(ChatSession.user_id == user_id)
    if book_id is not None:
        stmt = stmt.where(ChatSession.book_id == book_id)
    rows = list(session.exec(stmt.order_by(col(ChatSession.updated_at).desc())).all())
    if not rows:
        return ChatSessionListResponse(sessions=[])

    book_ids = list({r.book_id for r in rows if r.book_id})
    book_titles: dict[str, str] = {}
    if book_ids:
        db_books = session.exec(select(Book).where(col(Book.id).in_(book_ids))).all()
        book_titles = {b.id: b.title for b in db_books}

    session_ids = [r.id for r in rows]
    count_rows = session.exec(
        select(ChatMessage.session_id, func.count(col(ChatMessage.id)))
        .where(col(ChatMessage.session_id).in_(session_ids))
        .group_by(col(ChatMessage.session_id))
    ).all()
    counts = {sid: int(cnt) for sid, cnt in count_rows}

    return ChatSessionListResponse(
        sessions=[
            ChatSessionOut(
                id=r.id,
                user_id=r.user_id,
                book_id=r.book_id,
                book_title=book_titles.get(r.book_id) if r.book_id else None,
                title=r.title,
                message_count=counts.get(r.id, 0),
                created_at=r.created_at.isoformat(),
                updated_at=r.updated_at.isoformat(),
            )
            for r in rows
        ]
    )


def get_chat_session_messages(
    session: Session,
    session_id: str,
) -> ChatMessageListResponse:
    chat_session = session.get(ChatSession, session_id)
    if chat_session is None:
        raise HTTPException(status_code=404, detail="Chat session not found")

    rows = session.exec(
        select(ChatMessage)
        .where(ChatMessage.session_id == session_id)
        .order_by(col(ChatMessage.created_at).asc())
    ).all()

    return ChatMessageListResponse(
        session_id=chat_session.id,
        title=chat_session.title,
        book_id=chat_session.book_id,
        messages=[
            ChatMessageOut(
                id=m.id,
                role=m.role,
                content=m.content,
                selected_text=m.selected_text,
                created_at=m.created_at.isoformat(),
            )
            for m in rows
        ],
    )


def delete_chat_session(session: Session, session_id: str) -> dict[str, str]:
    chat_session = session.get(ChatSession, session_id)
    if chat_session is None:
        raise HTTPException(status_code=404, detail="Chat session not found")

    messages = session.exec(
        select(ChatMessage).where(ChatMessage.session_id == session_id)
    ).all()
    for msg in messages:
        session.delete(msg)
    session.delete(chat_session)
    session.commit()
    return {"message": "Delete successful"}


def _build_llm_config_response(config: UserLLMConfig | None) -> LLMConfigResponse:
    api_key = config.api_key if config is not None else ""
    return LLMConfigResponse(
        provider=config.provider if config is not None else "dashscope",
        base_url=config.base_url if config is not None else "",
        api_key_masked=mask_api_key(api_key),
        has_api_key=bool(api_key.strip()),
        has_server_default_key=bool(settings.DASHSCOPE_API_KEY.strip()),
        model=config.model if config is not None else "",
        persona=config.persona if config is not None else "warm_companion",
        custom_system_prompt=(
            config.custom_system_prompt if config is not None else ""
        ),
        providers=_provider_presets_out(),
        personas=_persona_presets_out(),
    )


def get_llm_config(session: Session, user_id: str) -> LLMConfigResponse:
    config = _get_user_llm_config(session=session, user_id=user_id)
    return _build_llm_config_response(config)


def update_llm_config(
    session: Session,
    req: LLMConfigUpdateRequest,
) -> LLMConfigResponse:
    provider = req.provider.strip()
    if provider not in PROVIDER_PRESETS:
        raise HTTPException(status_code=400, detail=f"Unsupported provider: {provider}")
    persona = req.persona.strip()
    if persona not in PERSONA_PRESETS:
        raise HTTPException(status_code=400, detail=f"Unsupported persona: {persona}")

    config = _get_user_llm_config(session=session, user_id=req.user_id)
    now = datetime.now(UTC)
    if config is None:
        config = UserLLMConfig(
            user_id=req.user_id,
            provider=provider,
            base_url=req.base_url.strip(),
            api_key=req.api_key.strip() if req.api_key is not None else "",
            model=req.model.strip(),
            persona=persona,
            custom_system_prompt=req.custom_system_prompt,
            updated_at=now,
        )
    else:
        config.provider = provider
        config.base_url = req.base_url.strip()
        if req.api_key is not None:
            config.api_key = req.api_key.strip()
        config.model = req.model.strip()
        config.persona = persona
        config.custom_system_prompt = req.custom_system_prompt
        config.updated_at = now

    session.add(config)
    session.commit()
    session.refresh(config)
    return _build_llm_config_response(config)


async def test_llm_config(session: Session, req: LLMTestRequest) -> LLMTestResponse:
    existing = _get_user_llm_config(session=session, user_id=req.user_id)
    provider = (
        req.provider.strip()
        if req.provider is not None
        else (existing.provider if existing is not None else "dashscope")
    )
    preset = PROVIDER_PRESETS.get(provider)
    same_provider = existing is not None and provider == existing.provider

    raw_base_url = (
        req.base_url.strip()
        if req.base_url is not None
        else (existing.base_url.strip() if same_provider and existing else "")
    )
    raw_model = (
        req.model.strip()
        if req.model is not None
        else (existing.model.strip() if same_provider and existing else "")
    )
    raw_api_key = (
        req.api_key.strip()
        if req.api_key is not None
        else (existing.api_key.strip() if same_provider and existing else "")
    )
    if provider == "dashscope" and not raw_api_key and req.api_key != "":
        raw_api_key = settings.DASHSCOPE_API_KEY.strip()

    base_url = raw_base_url or (preset["base_url"] if preset else "")
    model = raw_model or (preset["default_model"] if preset else "")
    requires_api_key = preset["requires_api_key"] if preset else False
    url = normalize_chat_completions_url(base_url)

    if not url:
        return LLMTestResponse(
            ok=False,
            message="未配置 Base URL",
            model=model,
            latency_ms=0,
        )
    if requires_api_key and not raw_api_key:
        return LLMTestResponse(
            ok=False,
            message="未配置 API Key",
            model=model,
            latency_ms=0,
        )

    payload = {
        "model": model,
        "messages": [{"role": "user", "content": "请回复OK"}],
        "max_tokens": 16,
    }
    headers = {"Content-Type": "application/json"}
    if raw_api_key:
        headers["Authorization"] = f"Bearer {raw_api_key}"

    start = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(url, json=payload, headers=headers)
            latency_ms = int((time.perf_counter() - start) * 1000)
            resp.raise_for_status()
            data = resp.json()
            reply = str(data["choices"][0]["message"]["content"]).strip()
            return LLMTestResponse(
                ok=True,
                message=reply[:80] if reply else "连接成功",
                model=model,
                latency_ms=latency_ms,
            )
    except httpx.HTTPStatusError as exc:
        latency_ms = int((time.perf_counter() - start) * 1000)
        logger.warning("LLM test HTTP error status=%s", exc.response.status_code)
        detail = f"HTTP {exc.response.status_code}"
        try:
            err_body = exc.response.json()
            if isinstance(err_body, dict):
                err_obj = err_body.get("error")
                if isinstance(err_obj, dict) and err_obj.get("message"):
                    detail = f"{detail}: {str(err_obj['message'])[:120]}"
        except ValueError:
            pass
        return LLMTestResponse(
            ok=False,
            message=detail,
            model=model,
            latency_ms=latency_ms,
        )
    except (KeyError, IndexError, TypeError, ValueError):
        latency_ms = int((time.perf_counter() - start) * 1000)
        return LLMTestResponse(
            ok=False,
            message="响应格式不符合 OpenAI 兼容规范",
            model=model,
            latency_ms=latency_ms,
        )
    except httpx.RequestError as exc:
        latency_ms = int((time.perf_counter() - start) * 1000)
        logger.warning("LLM test connection error: %s", exc)
        return LLMTestResponse(
            ok=False,
            message=f"连接失败: {type(exc).__name__}",
            model=model,
            latency_ms=latency_ms,
        )
