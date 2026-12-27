import {
  useChat,
  useChatMessages,
  useChatSessions,
  useDeleteChatSession,
} from "@/api/hooks/useChat";
import type { ChatRequest } from "@/api/types";
import { THEME_STYLES } from "@/lib/readerPrefs";
import type { ReaderTheme } from "@/lib/readerPrefs";
import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

interface AiOverlayProps {
  selectedText: string;
  bookContext: string;
  onClose: () => void;
  userId?: string;
  bookId?: string;
  onSaveNote?: (quote: string, note: string) => void;
  theme?: ReaderTheme;
}

interface ThreadMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  isError?: boolean;
}

const QUICK_PROMPTS = ["总结这段", "人物/背景分析", "结合我书架的书"] as const;

export default function AiOverlay({
  selectedText,
  bookContext,
  onClose,
  userId,
  bookId,
  onSaveNote,
  theme = "light",
}: AiOverlayProps) {
  const { mutate, isPending } = useChat();
  const canPersistSessions = Boolean(userId && bookId);
  const { data: sessionsData } = useChatSessions(
    canPersistSessions ? (userId ?? "") : "",
    canPersistSessions ? bookId : undefined,
  );
  const { mutate: deleteSession } = useDeleteChatSession(userId ?? "");

  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [loadingSessionId, setLoadingSessionId] = useState("");
  const { data: sessionMessagesData } = useChatMessages(loadingSessionId);

  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [input, setInput] = useState("");
  const [showSessions, setShowSessions] = useState(false);
  const [savedIds, setSavedIds] = useState<ReadonlySet<string>>(new Set());

  const firedRef = useRef(false);
  const nextLocalIdRef = useRef(1);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const palette = THEME_STYLES[theme];

  const makeLocalId = useCallback((prefix: string) => {
    const id = `${prefix}-${nextLocalIdRef.current}`;
    nextLocalIdRef.current += 1;
    return id;
  }, []);

  const sendMessage = useCallback(
    (promptText: string, options?: { includeQuote?: boolean }) => {
      const trimmed = promptText.trim();
      if (!trimmed) return;

      const userMsgId = makeLocalId("user");
      setMessages((prev) => [
        ...prev,
        { id: userMsgId, role: "user", content: trimmed },
      ]);

      const payload: ChatRequest = {
        message: trimmed,
        book_context: bookContext,
        ...(userId ? { user_id: userId } : {}),
        ...(bookId ? { book_id: bookId } : {}),
        ...(sessionId ? { session_id: sessionId } : {}),
        ...(options?.includeQuote && selectedText
          ? { selected_text: selectedText }
          : {}),
      };

      mutate(payload, {
        onSuccess: (res) => {
          if (res.session_id) {
            setSessionId(res.session_id);
          }
          setMessages((prev) => [
            ...prev,
            {
              id: res.message_id ?? makeLocalId("assistant"),
              role: "assistant",
              content: res.response,
            },
          ]);
        },
        onError: () => {
          setMessages((prev) => [
            ...prev,
            {
              id: makeLocalId("error"),
              role: "assistant",
              content: "无法连接 AI，请稍后重试",
              isError: true,
            },
          ]);
        },
      });
    },
    [bookContext, bookId, makeLocalId, mutate, selectedText, sessionId, userId],
  );

  useEffect(() => {
    if (firedRef.current || !selectedText) return;
    firedRef.current = true;
    sendMessage(`请解释这段文字的含义：${selectedText}`, {
      includeQuote: true,
    });
  }, [selectedText, sendMessage]);

  useEffect(() => {
    if (!loadingSessionId || !sessionMessagesData) return;
    if (sessionMessagesData.session_id !== loadingSessionId) return;
    setSessionId(sessionMessagesData.session_id);
    setMessages(
      sessionMessagesData.messages.map((msg) => ({
        id: msg.id,
        role: msg.role === "user" ? "user" : "assistant",
        content: msg.content,
      })),
    );
    setSavedIds(new Set());
    setLoadingSessionId("");
    setShowSessions(false);
  }, [loadingSessionId, sessionMessagesData]);

  useEffect(() => {
    if (messages.length === 0) return;
    bottomRef.current?.scrollIntoView?.({ behavior: "smooth" });
  }, [messages.length]);

  function handleSubmit() {
    const trimmed = input.trim();
    if (!trimmed || isPending) return;
    setInput("");
    sendMessage(trimmed, { includeQuote: messages.length === 0 });
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleSubmit();
    }
  }

  function handleNewConversation() {
    setSessionId(undefined);
    setLoadingSessionId("");
    setMessages([]);
    setInput("");
    setSavedIds(new Set());
    setShowSessions(false);
  }

  function handleSaveReply(msgId: string, reply: string) {
    onSaveNote?.(selectedText, reply);
    setSavedIds((prev) => {
      const next = new Set(prev);
      next.add(msgId);
      return next;
    });
  }

  const sessions = sessionsData?.sessions ?? [];

  return (
    <>
      <button
        type="button"
        aria-label="收起伴读"
        onClick={onClose}
        className="fixed inset-x-0 top-14 bottom-0 z-40 cursor-default border-0 bg-black/10 p-0"
      />
      <dialog
        open
        aria-labelledby="ai-overlay-title"
        data-theme={theme}
        className="fixed left-3 right-3 top-14 bottom-3 z-50 m-0 flex w-auto flex-col overflow-hidden rounded-2xl border p-0 shadow-2xl transition-colors sm:left-auto sm:right-4 sm:top-16 sm:bottom-4 sm:w-[calc(100%-2rem)] sm:max-w-md md:top-16"
        style={{
          backgroundColor: palette.pageBg,
          borderColor: palette.border,
          color: palette.text,
        }}
      >
        {/* Header */}
        <div
          className="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-3"
          style={{ borderColor: palette.border }}
        >
          <div className="min-w-0">
            <h2
              id="ai-overlay-title"
              className="truncate text-sm font-semibold"
              style={{ color: palette.text }}
            >
              会意伴读 · AI 解读
            </h2>
            {bookContext && (
              <p
                className="truncate text-[11px]"
                style={{ color: palette.mutedText }}
              >
                《{bookContext}》
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {canPersistSessions && (
              <button
                type="button"
                aria-expanded={showSessions}
                onClick={() => setShowSessions((v) => !v)}
                className="rounded-lg border px-2 py-1 text-[11px] transition hover:opacity-85"
                style={{
                  borderColor: palette.border,
                  backgroundColor: showSessions
                    ? palette.surfaceBg
                    : "transparent",
                  color: showSessions ? palette.accent : palette.mutedText,
                }}
              >
                历史对话
              </button>
            )}
            <button
              type="button"
              onClick={handleNewConversation}
              className="rounded-lg border px-2 py-1 text-[11px] transition hover:opacity-85"
              style={{
                borderColor: palette.border,
                color: palette.mutedText,
                backgroundColor: "transparent",
              }}
            >
              新对话
            </button>
            <button
              type="button"
              aria-label="关闭"
              onClick={onClose}
              className="rounded-md px-1.5 py-0.5 text-sm transition hover:opacity-80"
              style={{ color: palette.mutedText }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Optional past sessions drawer */}
        {showSessions && canPersistSessions && (
          <div
            className="max-h-48 shrink-0 overflow-y-auto border-b px-4 py-2"
            style={{
              backgroundColor: palette.surfaceBg,
              borderColor: palette.border,
            }}
          >
            {sessions.length === 0 ? (
              <p
                className="py-2 text-center text-xs"
                style={{ color: palette.mutedText }}
              >
                本书暂无历史对话
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {sessions.map((session) => {
                  const isActive = session.id === sessionId;
                  return (
                    <li
                      key={session.id}
                      className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5"
                      style={{
                        backgroundColor: palette.pageBg,
                        borderColor: isActive ? palette.accent : palette.border,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setLoadingSessionId(session.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p
                          className="truncate text-xs font-medium"
                          style={{
                            color: isActive ? palette.accent : palette.text,
                          }}
                        >
                          {session.title}
                        </p>
                        <p
                          className="text-[11px]"
                          style={{ color: palette.mutedText }}
                        >
                          {session.message_count} 条消息
                        </p>
                      </button>
                      <button
                        type="button"
                        aria-label={`删除对话 ${session.title}`}
                        onClick={() => {
                          deleteSession(session.id);
                          if (session.id === sessionId) {
                            handleNewConversation();
                          }
                        }}
                        className="shrink-0 text-[11px] transition hover:opacity-80"
                        style={{ color: "#B44747" }}
                      >
                        删除
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* Selected quote */}
        {selectedText && (
          <div
            className="shrink-0 border-b px-4 py-2.5"
            style={{ borderColor: palette.border }}
          >
            <blockquote
              className="max-h-20 overflow-y-auto rounded-r-lg border-l-2 px-3 py-1.5 text-xs italic leading-relaxed"
              style={{
                backgroundColor: palette.surfaceBg,
                borderLeftColor: palette.accent,
                color: palette.mutedText,
              }}
            >
              {selectedText}
            </blockquote>
          </div>
        )}

        {/* Message thread */}
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {messages.length === 0 && !isPending && (
            <p
              className="py-6 text-center text-xs leading-relaxed"
              style={{ color: palette.mutedText }}
            >
              向会意提问关于《{bookContext || "本书"}
              》的任何疑问，或点选下方快捷追问
            </p>
          )}

          {messages.map((msg) =>
            msg.role === "user" ? (
              <div key={msg.id} className="flex justify-end">
                <div
                  className="max-w-[85%] rounded-2xl rounded-br-sm px-3.5 py-2 text-xs leading-relaxed text-white"
                  style={{ backgroundColor: palette.accent }}
                >
                  {msg.content}
                </div>
              </div>
            ) : (
              <div key={msg.id} className="flex flex-col items-start gap-1">
                <div
                  className="max-w-[92%] rounded-2xl rounded-bl-sm border px-3.5 py-2.5 text-sm leading-relaxed"
                  style={{
                    backgroundColor: palette.surfaceBg,
                    borderColor: palette.border,
                    color: msg.isError ? "#B44747" : palette.text,
                  }}
                >
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                </div>
                {!msg.isError && (
                  <button
                    type="button"
                    onClick={() => handleSaveReply(msg.id, msg.content)}
                    className="ml-1 text-[11px] transition hover:opacity-80"
                    style={{ color: palette.accent }}
                  >
                    {savedIds.has(msg.id) ? "已存为笔记" : "存为笔记"}
                  </button>
                )}
              </div>
            ),
          )}

          {isPending && (
            <p className="text-xs italic" style={{ color: palette.mutedText }}>
              会意思考中…
            </p>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Quick prompt chips + composer */}
        <div
          className="shrink-0 border-t px-4 py-3"
          style={{ borderColor: palette.border }}
        >
          <div className="mb-2 flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={isPending}
                onClick={() =>
                  sendMessage(
                    selectedText && messages.length === 0
                      ? `${chip}：${selectedText}`
                      : chip,
                    { includeQuote: messages.length === 0 },
                  )
                }
                className="rounded-full border px-2.5 py-1 text-[11px] transition hover:opacity-85 disabled:opacity-40"
                style={{
                  borderColor: palette.border,
                  backgroundColor: palette.surfaceBg,
                  color: palette.text,
                }}
              >
                {chip}
              </button>
            ))}
          </div>

          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              aria-label="继续追问"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleComposerKeyDown}
              placeholder="继续追问…（Enter 发送）"
              className="flex-1 resize-none rounded-xl border px-3 py-2 text-xs leading-relaxed focus:outline-none focus:ring-1"
              style={{
                backgroundColor: palette.surfaceBg,
                borderColor: palette.border,
                color: palette.text,
              }}
            />
            <button
              type="button"
              disabled={isPending || input.trim().length === 0}
              onClick={handleSubmit}
              className="shrink-0 rounded-xl px-3.5 py-2 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-40"
              style={{ backgroundColor: palette.accent }}
            >
              发送
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
