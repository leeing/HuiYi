from fastapi import APIRouter

from app.api.deps import SessionDep
from app.schemas.chat import (
    ChatMessageListResponse,
    ChatRequest,
    ChatResponse,
    ChatSessionListResponse,
    LLMConfigResponse,
    LLMConfigUpdateRequest,
    LLMTestRequest,
    LLMTestResponse,
)
from app.services.chat_service import (
    delete_chat_session,
    get_chat_response,
    get_chat_session_messages,
    get_llm_config,
    list_chat_sessions,
    test_llm_config,
    update_llm_config,
)

router = APIRouter()


@router.post(
    "/chat",
    response_model=ChatResponse,
    response_model_exclude_none=True,
)
async def chat(req: ChatRequest, session: SessionDep) -> ChatResponse:
    meta: dict[str, str | None] = {}
    response_text = await get_chat_response(
        message=req.message,
        user_id=req.user_id,
        book_context=req.book_context,
        session=session,
        session_id=req.session_id,
        book_id=req.book_id,
        selected_text=req.selected_text,
        meta=meta,
    )
    return ChatResponse(
        response=response_text,
        session_id=meta.get("session_id"),
        message_id=meta.get("message_id"),
    )


@router.get("/chat/sessions", response_model=ChatSessionListResponse)
def get_sessions(
    user_id: str,
    session: SessionDep,
    book_id: str | None = None,
) -> ChatSessionListResponse:
    return list_chat_sessions(session=session, user_id=user_id, book_id=book_id)


@router.get(
    "/chat/sessions/{session_id}/messages",
    response_model=ChatMessageListResponse,
)
def get_session_messages(
    session_id: str,
    session: SessionDep,
) -> ChatMessageListResponse:
    return get_chat_session_messages(session=session, session_id=session_id)


@router.delete("/chat/sessions/{session_id}")
def delete_session(session_id: str, session: SessionDep) -> dict[str, str]:
    return delete_chat_session(session=session, session_id=session_id)


@router.get("/llm_config", response_model=LLMConfigResponse)
def read_llm_config(user_id: str, session: SessionDep) -> LLMConfigResponse:
    return get_llm_config(session=session, user_id=user_id)


@router.put("/llm_config", response_model=LLMConfigResponse)
def save_llm_config(
    req: LLMConfigUpdateRequest,
    session: SessionDep,
) -> LLMConfigResponse:
    return update_llm_config(session=session, req=req)


@router.post("/llm_config/test", response_model=LLMTestResponse)
async def test_llm_endpoint(
    req: LLMTestRequest,
    session: SessionDep,
) -> LLMTestResponse:
    return await test_llm_config(session=session, req=req)
