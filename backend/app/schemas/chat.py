from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    message: str
    user_id: str = ""
    book_context: str = ""
    session_id: str | None = None
    book_id: str | None = None
    selected_text: str | None = None


class ChatResponse(BaseModel):
    response: str
    session_id: str | None = None
    message_id: str | None = None


class ChatSessionOut(BaseModel):
    id: str
    user_id: str
    book_id: str | None = None
    book_title: str | None = None
    title: str
    message_count: int = 0
    created_at: str
    updated_at: str


class ChatSessionListResponse(BaseModel):
    sessions: list[ChatSessionOut] = Field(default_factory=list)


class ChatMessageOut(BaseModel):
    id: str
    role: str
    content: str
    selected_text: str | None = None
    created_at: str


class ChatMessageListResponse(BaseModel):
    session_id: str
    title: str
    book_id: str | None = None
    messages: list[ChatMessageOut] = Field(default_factory=list)


class ProviderPresetOut(BaseModel):
    id: str
    label: str
    base_url: str
    default_model: str
    requires_api_key: bool


class PersonaPresetOut(BaseModel):
    id: str
    label: str
    description: str


class LLMConfigResponse(BaseModel):
    provider: str
    base_url: str
    api_key_masked: str
    has_api_key: bool
    has_server_default_key: bool
    model: str
    persona: str
    custom_system_prompt: str
    providers: list[ProviderPresetOut] = Field(default_factory=list)
    personas: list[PersonaPresetOut] = Field(default_factory=list)


class LLMConfigUpdateRequest(BaseModel):
    user_id: str
    provider: str
    base_url: str = ""
    api_key: str | None = None  # None = keep existing, "" = clear
    model: str = ""
    persona: str = "warm_companion"
    custom_system_prompt: str = ""


class LLMTestRequest(BaseModel):
    user_id: str
    provider: str | None = None
    base_url: str | None = None
    api_key: str | None = None
    model: str | None = None


class LLMTestResponse(BaseModel):
    ok: bool
    message: str
    model: str
    latency_ms: int
