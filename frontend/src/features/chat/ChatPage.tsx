import { ApiError, apiClient } from "@/api/client";
import type {
  BooksResponse,
  ChatMessage,
  ChatMessageListResponse,
  ChatRequest,
  ChatResponse,
  ChatSession,
  ChatSessionListResponse,
} from "@/api/types";
import { useAuth } from "@/app/AuthContext";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { Link } from "react-router-dom";

const QUICK_STARTERS = [
  "总结我最近在读的书",
  "根据我的书架推荐下一本书",
  "帮我梳理本书核心思想",
] as const;

function formatSessionDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export default function ChatPage() {
  const auth = useAuth();
  const userId = auth.status === "authenticated" ? auth.userId : "";
  const queryClient = useQueryClient();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [loadedSessionId, setLoadedSessionId] = useState<string | null>(null);
  const [selectedBookId, setSelectedBookId] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const booksQuery = useQuery({
    queryKey: ["books", userId],
    queryFn: () =>
      apiClient<BooksResponse>(`/books?user_id=${encodeURIComponent(userId)}`),
    enabled: userId.length > 0,
  });

  const sessionsQuery = useQuery({
    queryKey: ["chat-sessions", userId],
    queryFn: () =>
      apiClient<ChatSessionListResponse>(
        `/chat/sessions?user_id=${encodeURIComponent(userId)}`,
      ),
    enabled: userId.length > 0,
  });

  const messagesQuery = useQuery({
    queryKey: ["chat-messages", loadedSessionId],
    queryFn: () =>
      apiClient<ChatMessageListResponse>(
        `/chat/sessions/${encodeURIComponent(loadedSessionId ?? "")}/messages`,
      ),
    enabled: loadedSessionId !== null,
  });

  useEffect(() => {
    if (
      loadedSessionId &&
      messagesQuery.data &&
      messagesQuery.data.session_id === loadedSessionId &&
      activeSessionId === loadedSessionId
    ) {
      setMessages(messagesQuery.data.messages);
    }
  }, [messagesQuery.data, loadedSessionId, activeSessionId]);

  const books = booksQuery.data?.books ?? [];
  const sessions = sessionsQuery.data?.sessions ?? [];
  const selectedBook = books.find((b) => b.id === selectedBookId) ?? null;
  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;

  const sendMutation = useMutation({
    mutationFn: (variables: {
      text: string;
      tempUserId: string;
      sessionId: string | null;
      bookId: string;
      bookContext: string | null;
    }) => {
      const payload: ChatRequest = {
        message: variables.text,
        user_id: userId,
      };
      if (variables.sessionId) {
        payload.session_id = variables.sessionId;
      }
      if (variables.bookId) {
        payload.book_id = variables.bookId;
      }
      if (variables.bookContext) {
        payload.book_context = variables.bookContext;
      }
      return apiClient<ChatResponse>("/chat", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (data, variables) => {
      const assistantMessage: ChatMessage = {
        id: data.message_id ?? `assistant-${Date.now()}`,
        role: "assistant",
        content: data.response,
        selected_text: null,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMessage]);
      setSendError(null);

      const resolvedSessionId = data.session_id ?? variables.sessionId;
      if (resolvedSessionId) {
        if (!variables.sessionId) {
          setActiveSessionId(resolvedSessionId);
        }
        // Clear cached messages so revisiting this session later pulls fresh DB state
        // without clobbering the live optimistic thread right now.
        queryClient.removeQueries({
          queryKey: ["chat-messages", resolvedSessionId],
        });
      }
      void queryClient.invalidateQueries({
        queryKey: ["chat-sessions", userId],
      });
    },
    onError: (err, variables) => {
      setMessages((prev) => prev.filter((m) => m.id !== variables.tempUserId));
      setDraft((prev) => (prev.trim() ? prev : variables.text));
      setSendError(
        err instanceof ApiError
          ? err.detail
          : "无法连接 AI 书友，请检查网络或前往 AI 设置",
      );
    },
  });

  const deleteSessionMutation = useMutation({
    mutationFn: (sessionId: string) =>
      apiClient<{ message: string }>(
        `/chat/sessions/${encodeURIComponent(sessionId)}`,
        { method: "DELETE" },
      ),
    onSuccess: (_, sessionId) => {
      queryClient.removeQueries({ queryKey: ["chat-messages", sessionId] });
      if (activeSessionId === sessionId) {
        setActiveSessionId(null);
        setLoadedSessionId(null);
        setMessages([]);
        setSendError(null);
      }
      void queryClient.invalidateQueries({
        queryKey: ["chat-sessions", userId],
      });
    },
    onError: (err) => {
      setSendError(
        err instanceof ApiError ? err.detail : "删除对话失败，请稍后重试",
      );
    },
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll whenever messages or pending state changes
  useEffect(() => {
    if (messages.length > 0 || sendMutation.isPending) {
      messagesEndRef.current?.scrollIntoView?.({
        behavior: "smooth",
        block: "end",
      });
    }
  }, [messages.length, sendMutation.isPending]);

  function handleNewConversation() {
    setActiveSessionId(null);
    setLoadedSessionId(null);
    setMessages([]);
    setSendError(null);
    setSidebarOpen(false);
  }

  function handleSelectSession(session: ChatSession) {
    setActiveSessionId(session.id);
    setLoadedSessionId(session.id);
    setSelectedBookId(session.book_id ?? "");
    setMessages([]);
    setSendError(null);
    setSidebarOpen(false);
  }

  function sendMessage(rawText: string) {
    const text = rawText.trim();
    if (!text || !userId || sendMutation.isPending) return;

    const tempUserId = `temp-user-${Date.now()}`;
    const optimisticUser: ChatMessage = {
      id: tempUserId,
      role: "user",
      content: text,
      selected_text: null,
      created_at: new Date().toISOString(),
    };

    const bookContext = selectedBook
      ? `当前讨论书籍：《${selectedBook.title}》${selectedBook.author ? `，作者：${selectedBook.author}` : ""}`
      : null;

    setLoadedSessionId(null);
    setMessages((prev) => [...prev, optimisticUser]);
    setDraft("");
    setSendError(null);

    sendMutation.mutate({
      text,
      tempUserId,
      sessionId: activeSessionId,
      bookId: selectedBookId,
      bookContext,
    });
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    sendMessage(draft);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      sendMessage(draft);
    }
  }

  const isLoadingExisting =
    loadedSessionId !== null &&
    messagesQuery.isLoading &&
    messages.length === 0;
  const showEmptyState =
    !isLoadingExisting &&
    !(loadedSessionId !== null && messagesQuery.isError) &&
    messages.length === 0 &&
    !sendMutation.isPending;

  const headerTitle =
    activeSession?.title ??
    (loadedSessionId !== null ? messagesQuery.data?.title : undefined) ??
    "新对话";
  const contextLabel = selectedBook
    ? `《${selectedBook.title}》`
    : activeSession?.book_title
      ? `《${activeSession.book_title}》`
      : "全部书架";

  return (
    <div className="flex h-[calc(100dvh-13rem)] min-h-[420px] overflow-hidden rounded-2xl border border-ink-dark/10 bg-xuan-paper text-ink-dark shadow-sm md:h-[calc(100dvh-8.75rem)]">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <button
          type="button"
          aria-label="收起对话列表"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 cursor-default bg-ink-dark/30 backdrop-blur-[1px] md:hidden"
        />
      )}

      {/* Left sidebar / mobile drawer */}
      <aside
        aria-label="对话侧边栏"
        className={`fixed inset-y-0 left-0 z-40 flex w-72 shrink-0 flex-col border-r border-ink-dark/10 bg-[#F4EFE8] transition-transform duration-200 md:static md:translate-x-0 ${
          sidebarOpen ? "translate-x-0 shadow-xl" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-ink-dark/10 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              className="rounded-md px-1.5 py-1 text-xs text-ink-dark/55 transition hover:bg-ink-dark/5 hover:text-ink-dark"
            >
              ← 书架
            </Link>
            <span className="h-3.5 w-px bg-ink-dark/15" aria-hidden="true" />
            <span className="font-serif text-sm font-semibold tracking-wide text-ink-dark">
              会意 · 对话
            </span>
          </div>
          <button
            type="button"
            aria-label="关闭对话列表"
            onClick={() => setSidebarOpen(false)}
            className="rounded-md p-1 text-ink-dark/50 hover:bg-ink-dark/5 hover:text-ink-dark md:hidden"
          >
            ✕
          </button>
        </div>

        <div className="space-y-3 border-b border-ink-dark/10 p-4">
          <button
            type="button"
            onClick={handleNewConversation}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-warm-red px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-warm-red/90"
          >
            <span aria-hidden="true">+</span>
            <span>新对话</span>
          </button>

          <div>
            <label
              htmlFor="chat-book-select"
              className="mb-1.5 block text-[11px] font-medium text-ink-dark/50"
            >
              讨论书境
            </label>
            <select
              id="chat-book-select"
              aria-label="选择书籍上下文"
              value={selectedBookId}
              onChange={(e) => setSelectedBookId(e.target.value)}
              className="w-full rounded-xl border border-ink-dark/15 bg-white/90 px-3 py-2 text-sm text-ink-dark outline-none transition focus:border-warm-red/50 focus:ring-2 focus:ring-warm-red/10"
            >
              <option value="">全部书架</option>
              {books.map((book) => (
                <option key={book.id} value={book.id}>
                  《{book.title}》
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-3">
          <p className="mb-2 px-2 text-[11px] font-medium tracking-wider text-ink-dark/40">
            历史对话
          </p>

          {sessionsQuery.isLoading && (
            <p className="px-2 py-4 text-xs text-ink-dark/40">加载中…</p>
          )}

          {sessionsQuery.isError && (
            <div className="px-2 py-3 text-xs text-warm-red">
              <p>对话列表加载失败</p>
              <button
                type="button"
                onClick={() => {
                  void sessionsQuery.refetch();
                }}
                className="mt-1 underline"
              >
                重试
              </button>
            </div>
          )}

          {!sessionsQuery.isLoading &&
            !sessionsQuery.isError &&
            sessions.length === 0 && (
              <p className="px-2 py-6 text-center text-xs leading-relaxed text-ink-dark/40">
                暂无历史对话
                <br />
                点击“新对话”或直接提问
              </p>
            )}

          <ul className="space-y-1">
            {sessions.map((session) => {
              const isActive = activeSessionId === session.id;
              const isDeleting =
                deleteSessionMutation.isPending &&
                deleteSessionMutation.variables === session.id;

              return (
                <li
                  key={session.id}
                  className={`group flex items-start gap-1 rounded-xl border p-1 transition ${
                    isActive
                      ? "border-warm-red/30 bg-warm-red/10"
                      : "border-transparent hover:bg-ink-dark/5"
                  }`}
                >
                  <button
                    type="button"
                    aria-current={isActive ? "true" : undefined}
                    onClick={() => handleSelectSession(session)}
                    className="min-w-0 flex-1 px-2 py-1.5 text-left"
                  >
                    <p
                      className={`truncate text-sm ${
                        isActive
                          ? "font-medium text-ink-dark"
                          : "text-ink-dark/80"
                      }`}
                    >
                      {session.title}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-dark/45">
                      {session.book_title && (
                        <span className="max-w-[110px] truncate rounded bg-white/70 px-1.5 py-0.5 text-ink-dark/60">
                          《{session.book_title}》
                        </span>
                      )}
                      <span className="rounded-full bg-ink-dark/5 px-1.5 py-0.5">
                        {session.message_count} 条
                      </span>
                      <span>{formatSessionDate(session.updated_at)}</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    aria-label={`删除对话 ${session.title}`}
                    title="删除对话"
                    disabled={isDeleting}
                    onClick={() => deleteSessionMutation.mutate(session.id)}
                    className="mt-1 shrink-0 rounded-lg p-1.5 text-xs text-ink-dark/35 transition hover:bg-warm-red/10 hover:text-warm-red disabled:opacity-40"
                  >
                    <svg
                      className="h-3.5 w-3.5"
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      aria-hidden="true"
                    >
                      <path
                        d="M5 6h10m-8.5 0l.5-2h6l.5 2m-7 0v9a1 1 0 001 1h5a1 1 0 001-1V6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </aside>

      {/* Main conversation pane */}
      <div className="flex min-w-0 flex-1 flex-col bg-xuan-paper">
        {/* Conversation header */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-ink-dark/10 bg-white/70 px-4 py-3.5 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="打开对话列表"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-ink-dark/15 bg-white p-2 text-ink-dark/70 hover:text-ink-dark md:hidden"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                aria-hidden="true"
              >
                <path d="M3 5h14M3 10h14M3 15h14" strokeLinecap="round" />
              </svg>
            </button>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate font-serif text-base font-semibold text-ink-dark sm:text-lg">
                  {headerTitle}
                </h1>
                <span className="shrink-0 rounded-full border border-ink-dark/15 bg-xuan-paper px-2.5 py-0.5 text-xs text-ink-dark/65">
                  {contextLabel}
                </span>
              </div>
              <p className="hidden text-xs text-ink-dark/40 sm:block">
                会意 · 懂书也懂你
              </p>
            </div>
          </div>

          <Link
            to="/profile?tab=ai"
            title="前往个人中心配置 AI 模型与人设"
            className="shrink-0 rounded-full border border-ink-dark/15 bg-white px-3 py-1.5 text-xs text-ink-dark/65 transition hover:border-warm-red/40 hover:text-warm-red"
          >
            AI 设置
          </Link>
        </header>

        {/* Scrollable message thread */}
        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
            {isLoadingExisting && (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-warm-red/25 border-t-warm-red" />
                <p className="mt-3 text-sm text-ink-dark/45">
                  正在加载对话记录…
                </p>
              </div>
            )}

            {loadedSessionId !== null && messagesQuery.isError && (
              <div
                role="alert"
                className="flex flex-col items-center justify-center rounded-2xl border border-warm-red/20 bg-white/80 px-6 py-12 text-center"
              >
                <p className="text-sm text-warm-red">
                  {messagesQuery.error instanceof ApiError
                    ? messagesQuery.error.detail
                    : "对话记录加载失败，请稍后重试"}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    void messagesQuery.refetch();
                  }}
                  className="mt-4 rounded-lg border border-warm-red/30 px-4 py-1.5 text-xs text-warm-red transition hover:bg-warm-red hover:text-white"
                >
                  重试
                </button>
              </div>
            )}

            {showEmptyState && (
              <div className="flex flex-col items-center justify-center px-2 py-12 text-center sm:py-20">
                <p className="text-xs tracking-[0.2em] text-ink-dark/40">
                  正在探讨
                </p>
                <h2 className="mt-2 font-serif text-2xl font-semibold tracking-wide text-ink-dark">
                  {selectedBook ? `《${selectedBook.title}》` : "会意"}
                </h2>
                <p className="mt-1.5 text-sm text-ink-dark/50">
                  {selectedBook
                    ? selectedBook.author || "深度解读模式"
                    : "懂书也懂你，与书友静心一叙"}
                </p>
                <span className="mt-4 rounded-full border border-ink-dark/15 bg-white/80 px-3.5 py-1 text-xs text-ink-dark/60">
                  深度解读模式
                </span>

                <div className="mt-10 flex w-full max-w-xl flex-wrap items-center justify-center gap-2.5">
                  {QUICK_STARTERS.map((starter) => (
                    <button
                      key={starter}
                      type="button"
                      onClick={() => sendMessage(starter)}
                      className="rounded-full border border-ink-dark/15 bg-white px-4 py-2 text-xs text-ink-dark/75 shadow-sm transition hover:border-warm-red/40 hover:bg-warm-red/5 hover:text-warm-red sm:text-sm"
                    >
                      {starter}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!isLoadingExisting &&
              messages.map((msg) => {
                const isUser = msg.role === "user";
                if (isUser) {
                  return (
                    <div
                      key={msg.id}
                      className="flex max-w-[85%] flex-col items-end self-end sm:max-w-[75%]"
                    >
                      <span className="mb-1.5 pr-1 text-xs text-ink-dark/45">
                        我
                      </span>
                      <div className="rounded-2xl rounded-tr-sm bg-[#EFEAE2] px-4 py-3 text-sm leading-relaxed text-ink-dark shadow-sm">
                        {msg.selected_text && (
                          <blockquote className="mb-2.5 rounded-r border-l-2 border-warm-red/60 bg-white/60 px-3 py-2 font-serif text-xs italic leading-relaxed text-ink-dark/75">
                            “{msg.selected_text}”
                          </blockquote>
                        )}
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={msg.id}
                    className="flex max-w-[92%] flex-col items-start self-start sm:max-w-[82%]"
                  >
                    <div className="border-l-2 border-ink-dark/20 pl-4">
                      <p className="mb-1.5 text-xs text-ink-dark/50">
                        AI 读书助手
                      </p>
                      {msg.selected_text && (
                        <blockquote className="mb-2.5 rounded-r border-l-2 border-ink-dark/25 bg-white/60 px-3 py-2 font-serif text-xs italic leading-relaxed text-ink-dark/70">
                          “{msg.selected_text}”
                        </blockquote>
                      )}
                      <div className="whitespace-pre-wrap text-sm leading-7 text-ink-dark/90">
                        {msg.content}
                      </div>
                    </div>
                  </div>
                );
              })}

            {sendMutation.isPending && (
              <div className="flex max-w-[85%] flex-col items-start self-start">
                <div className="border-l-2 border-warm-red/40 pl-4">
                  <p className="mb-1.5 text-xs text-ink-dark/50">AI 读书助手</p>
                  <p className="flex items-center gap-2 text-sm text-ink-dark/55">
                    <span
                      className="inline-block h-2 w-2 animate-pulse rounded-full bg-warm-red/70"
                      aria-hidden="true"
                    />
                    会意正在思考…
                  </p>
                </div>
              </div>
            )}

            {sendError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warm-red/30 bg-warm-red/5 px-4 py-3 text-sm text-warm-red"
              >
                <span>{sendError}</span>
                <div className="flex items-center gap-3 text-xs">
                  <Link
                    to="/profile"
                    className="underline hover:text-warm-red/80"
                  >
                    检查 AI 设置
                  </Link>
                  <button
                    type="button"
                    onClick={() => setSendError(null)}
                    className="text-warm-red/70 hover:text-warm-red"
                  >
                    关闭
                  </button>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </main>

        {/* Composer */}
        <footer className="shrink-0 border-t border-ink-dark/10 bg-xuan-paper/95 px-4 py-3.5 sm:px-8">
          <form onSubmit={handleSubmit} className="mx-auto max-w-3xl">
            <div className="flex items-end gap-2 rounded-2xl border border-ink-dark/15 bg-white p-2 shadow-sm transition focus-within:border-warm-red/50 focus-within:ring-2 focus-within:ring-warm-red/10">
              <textarea
                aria-label="输入消息"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleKeyDown}
                rows={1}
                placeholder={
                  selectedBook
                    ? `围绕《${selectedBook.title}》向 AI 提问…`
                    : "向 AI 提问关于书架或阅读的思考…"
                }
                className="max-h-36 min-h-[40px] flex-1 resize-none bg-transparent px-2.5 py-2 text-sm leading-relaxed text-ink-dark placeholder:text-ink-dark/35 outline-none"
              />
              <button
                type="submit"
                aria-label="发送"
                disabled={!draft.trim() || !userId || sendMutation.isPending}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-1 rounded-xl bg-ink-dark px-4 text-sm font-medium text-white transition hover:bg-warm-red disabled:cursor-not-allowed disabled:opacity-40"
              >
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M3.2 4.3a.75.75 0 01.9-.2l12.6 5.2a.75.75 0 010 1.4L4.1 15.9a.75.75 0 01-1-.9L4.7 10 3.1 5a.75.75 0 01.1-.7zm2.8 4.95L5.2 12.9l7.1-2.9-6.3-.75z" />
                </svg>
                <span className="hidden sm:inline">发送</span>
              </button>
            </div>
            <p className="mt-1.5 text-center text-[11px] text-ink-dark/35">
              Enter 发送 · Shift+Enter 换行
            </p>
          </form>
        </footer>
      </div>
    </div>
  );
}
