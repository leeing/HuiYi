import type {
  AddPublicBookRequest,
  AddPublicBookResponse,
  AppConfigResponse,
  AuthResponse,
  BookContentResponse,
  Bookmark,
  BookmarkCreateRequest,
  BookmarkListResponse,
  BookMetadataResponse,
  BooksResponse,
  BookUpdateRequest,
  ChatMessageListResponse,
  ChatRequest,
  ChatResponse,
  ChatSessionListResponse,
  CurrentBookResponse,
  Highlight,
  HighlightCreateRequest,
  HighlightListResponse,
  HighlightUpdateRequest,
  LLMConfig,
  LLMConfigUpdateRequest,
  LLMTestRequest,
  LLMTestResponse,
  LoginRequest,
  MessageResponse,
  ProfileListResponse,
  PublicLibraryResponse,
  ReadingActivityRequest,
  ReadingActivityResponse,
  ReadingStats,
  RegisterRequest,
  UpdateCurrentBookRequest,
  UpdateCurrentBookResponse,
  UpdateUserProfileRequest,
  UploadRequest,
  UploadResponse,
  UserProfile,
} from "./types";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly detail: string,
  ) {
    super(`API error ${status}: ${detail}`);
    this.name = "ApiError";
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

export type FetchLike = typeof fetch;

/**
 * Normalize a user-provided HuiYi backend URL:
 * - trims whitespace
 * - prepends `http://` when no scheme is supplied
 * - removes trailing slashes and a trailing `/api` suffix
 */
export function normalizeBaseUrl(rawUrl: string): string {
  let trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error("服务器地址不能为空");
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `http://${trimmed}`;
  }
  trimmed = trimmed.replace(/\/+$/, "");
  if (/\/api$/i.test(trimmed)) {
    trimmed = trimmed.slice(0, -4);
  }
  return trimmed.replace(/\/+$/, "");
}

function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const entries: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      entries.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
    }
  }
  return entries.length > 0 ? `?${entries.join("&")}` : "";
}

export class HuiYiClient {
  public readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;

  constructor(baseUrl: string, fetchImpl: FetchLike = globalThis.fetch) {
    this.baseUrl = normalizeBaseUrl(baseUrl);
    this.fetchImpl = fetchImpl;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const callerHeaders: Record<string, string> =
      init.headers && typeof init.headers === "object" && !Array.isArray(init.headers)
        ? (init.headers as Record<string, string>)
        : {};

    const response = await this.fetchImpl(`${this.baseUrl}/api${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...callerHeaders,
      },
    });

    if (!response.ok) {
      await this.throwApiError(response);
    }

    return (await response.json()) as T;
  }

  private async requestText(path: string, init: RequestInit = {}): Promise<string> {
    const response = await this.fetchImpl(`${this.baseUrl}/api${path}`, init);
    if (!response.ok) {
      await this.throwApiError(response);
    }
    return response.text();
  }

  private async throwApiError(response: Response): Promise<never> {
    let detail = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { detail?: string };
      if (typeof body.detail === "string" && body.detail.trim()) {
        detail = body.detail;
      }
    } catch {
      // Fallback to HTTP status text/code
    }
    throw new ApiError(response.status, detail);
  }

  // ---- Config & Auth ----

  getAppConfig(): Promise<AppConfigResponse> {
    return this.request<AppConfigResponse>("/app_config");
  }

  getProfiles(): Promise<ProfileListResponse> {
    return this.request<ProfileListResponse>("/profiles");
  }

  login(req: LoginRequest): Promise<AuthResponse> {
    return this.request<AuthResponse>("/login", {
      method: "POST",
      body: JSON.stringify(req),
    });
  }

  register(req: RegisterRequest): Promise<AuthResponse> {
    return this.request<AuthResponse>("/register", {
      method: "POST",
      body: JSON.stringify(req),
    });
  }

  // ---- User Profile & Reading Position ----

  getUserProfile(userId: string): Promise<UserProfile> {
    return this.request<UserProfile>(`/user_profile${buildQuery({ user_id: userId })}`);
  }

  updateUserProfile(req: UpdateUserProfileRequest): Promise<UserProfile> {
    return this.request<UserProfile>("/user_profile", {
      method: "PATCH",
      body: JSON.stringify(req),
    });
  }

  getCurrentBook(userId: string): Promise<CurrentBookResponse> {
    return this.request<CurrentBookResponse>(`/current_book${buildQuery({ user_id: userId })}`);
  }

  updateCurrentBook(req: UpdateCurrentBookRequest): Promise<UpdateCurrentBookResponse> {
    return this.request<UpdateCurrentBookResponse>("/update_current_book", {
      method: "POST",
      body: JSON.stringify(req),
    });
  }

  // ---- Books ----

  getBooks(userId: string): Promise<BooksResponse> {
    return this.request<BooksResponse>(`/books${buildQuery({ user_id: userId })}`);
  }

  getBookContent(bookId: string): Promise<BookContentResponse> {
    return this.request<BookContentResponse>(`/book_content${buildQuery({ book_id: bookId })}`);
  }

  getBookMetadata(bookId: string): Promise<BookMetadataResponse> {
    return this.request<BookMetadataResponse>(`/book_metadata/${encodeURIComponent(bookId)}`);
  }

  uploadBook(req: UploadRequest): Promise<UploadResponse> {
    return this.request<UploadResponse>("/upload", {
      method: "POST",
      body: JSON.stringify(req),
    });
  }

  updateBook(bookId: string, req: BookUpdateRequest): Promise<MessageResponse> {
    return this.request<MessageResponse>(`/book/${encodeURIComponent(bookId)}`, {
      method: "PATCH",
      body: JSON.stringify(req),
    });
  }

  deleteBook(bookId: string): Promise<MessageResponse> {
    return this.request<MessageResponse>(`/book/${encodeURIComponent(bookId)}`, {
      method: "DELETE",
    });
  }

  // ---- Public Library ----

  getPublicLibrary(params?: {
    userId?: string;
    category?: string;
    q?: string;
  }): Promise<PublicLibraryResponse> {
    return this.request<PublicLibraryResponse>(
      `/public_library${buildQuery({
        user_id: params?.userId,
        category: params?.category,
        q: params?.q,
      })}`,
    );
  }

  addPublicBook(slug: string, req: AddPublicBookRequest): Promise<AddPublicBookResponse> {
    return this.request<AddPublicBookResponse>(
      `/public_library/${encodeURIComponent(slug)}/add`,
      {
        method: "POST",
        body: JSON.stringify(req),
      },
    );
  }

  // ---- Highlights & Bookmarks ----

  getHighlights(
    userId: string,
    filters?: { bookId?: string; color?: string; q?: string },
  ): Promise<HighlightListResponse> {
    return this.request<HighlightListResponse>(
      `/highlights${buildQuery({
        user_id: userId,
        book_id: filters?.bookId,
        color: filters?.color,
        q: filters?.q,
      })}`,
    );
  }

  createHighlight(req: HighlightCreateRequest): Promise<Highlight> {
    return this.request<Highlight>("/highlights", {
      method: "POST",
      body: JSON.stringify(req),
    });
  }

  updateHighlight(highlightId: string, req: HighlightUpdateRequest): Promise<Highlight> {
    return this.request<Highlight>(`/highlights/${encodeURIComponent(highlightId)}`, {
      method: "PATCH",
      body: JSON.stringify(req),
    });
  }

  deleteHighlight(highlightId: string): Promise<MessageResponse> {
    return this.request<MessageResponse>(`/highlights/${encodeURIComponent(highlightId)}`, {
      method: "DELETE",
    });
  }

  exportHighlightsMarkdown(userId: string, bookId?: string): Promise<string> {
    return this.requestText(
      `/highlights/export${buildQuery({
        user_id: userId,
        book_id: bookId,
      })}`,
    );
  }

  getBookmarks(userId: string, bookId: string): Promise<BookmarkListResponse> {
    return this.request<BookmarkListResponse>(
      `/bookmarks${buildQuery({
        user_id: userId,
        book_id: bookId,
      })}`,
    );
  }

  upsertBookmark(req: BookmarkCreateRequest): Promise<Bookmark> {
    return this.request<Bookmark>("/bookmarks", {
      method: "POST",
      body: JSON.stringify(req),
    });
  }

  deleteBookmark(bookmarkId: string): Promise<MessageResponse> {
    return this.request<MessageResponse>(`/bookmarks/${encodeURIComponent(bookmarkId)}`, {
      method: "DELETE",
    });
  }

  // ---- AI Chat & Sessions ----

  chat(req: ChatRequest): Promise<ChatResponse> {
    return this.request<ChatResponse>("/chat", {
      method: "POST",
      body: JSON.stringify(req),
    });
  }

  getChatSessions(userId: string, bookId?: string): Promise<ChatSessionListResponse> {
    return this.request<ChatSessionListResponse>(
      `/chat/sessions${buildQuery({
        user_id: userId,
        book_id: bookId,
      })}`,
    );
  }

  getChatMessages(sessionId: string): Promise<ChatMessageListResponse> {
    return this.request<ChatMessageListResponse>(
      `/chat/sessions/${encodeURIComponent(sessionId)}/messages`,
    );
  }

  deleteChatSession(sessionId: string): Promise<MessageResponse> {
    return this.request<MessageResponse>(`/chat/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    });
  }

  // ---- LLM Configuration ----

  getLLMConfig(userId: string): Promise<LLMConfig> {
    return this.request<LLMConfig>(`/llm_config${buildQuery({ user_id: userId })}`);
  }

  updateLLMConfig(req: LLMConfigUpdateRequest): Promise<LLMConfig> {
    return this.request<LLMConfig>("/llm_config", {
      method: "PUT",
      body: JSON.stringify(req),
    });
  }

  testLLMConfig(req: LLMTestRequest): Promise<LLMTestResponse> {
    return this.request<LLMTestResponse>("/llm_config/test", {
      method: "POST",
      body: JSON.stringify(req),
    });
  }

  // ---- Reading Stats & Activity ----

  recordReadingActivity(req: ReadingActivityRequest): Promise<ReadingActivityResponse> {
    return this.request<ReadingActivityResponse>("/reading_activity", {
      method: "POST",
      body: JSON.stringify(req),
    });
  }

  getStats(userId: string, year?: number): Promise<ReadingStats> {
    return this.request<ReadingStats>(
      `/stats${buildQuery({
        user_id: userId,
        year,
      })}`,
    );
  }
}

export function createHuiYiClient(baseUrl: string, fetchImpl?: FetchLike): HuiYiClient {
  return new HuiYiClient(baseUrl, fetchImpl);
}
