import { server } from "@/test/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http } from "msw";
import type React from "react";
import { describe, expect, it, vi } from "vitest";
import {
  useChat,
  useChatMessages,
  useChatSessions,
  useDeleteChatSession,
} from "./useChat";

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return {
    queryClient,
    wrapper: function Wrapper({ children }: { children: React.ReactNode }) {
      return (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      );
    },
  };
}

describe("useChat", () => {
  it("sends a chat message and returns the AI response", async () => {
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useChat(), { wrapper });
    result.current.mutate({ message: "解释这段文字", book_context: "第一章" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.response).toBe("这是一个测试 AI 回复。");
  });

  it("fetches chat sessions, loads messages, and deletes a session", async () => {
    let seenSessionsUrl = "";
    server.use(
      http.get("/api/chat/sessions", ({ request }) => {
        seenSessionsUrl = request.url;
        return Response.json({
          sessions: [
            {
              id: "sess-1",
              user_id: "u1",
              book_id: "b1",
              book_title: "测试书籍",
              title: "关于第一章",
              message_count: 2,
              created_at: "2026-12-26T00:00:00+00:00",
              updated_at: "2026-12-26T00:00:00+00:00",
            },
          ],
        });
      }),
      http.get("/api/chat/sessions/:sessionId/messages", ({ params }) =>
        Response.json({
          session_id: String(params.sessionId),
          title: "关于第一章",
          book_id: "b1",
          messages: [
            {
              id: "m1",
              role: "user",
              content: "什么意思",
              selected_text: null,
              created_at: "2026-12-26T00:00:00+00:00",
            },
            {
              id: "m2",
              role: "assistant",
              content: "含义如下",
              selected_text: null,
              created_at: "2026-12-26T00:00:00+00:00",
            },
          ],
        }),
      ),
    );

    const { wrapper, queryClient } = makeWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const sessionsHook = renderHook(() => useChatSessions("u1", "b1"), {
      wrapper,
    });
    await waitFor(() =>
      expect(sessionsHook.result.current.isSuccess).toBe(true),
    );
    expect(seenSessionsUrl).toContain("user_id=u1");
    expect(seenSessionsUrl).toContain("book_id=b1");
    expect(sessionsHook.result.current.data?.sessions[0]?.id).toBe("sess-1");

    const messagesHook = renderHook(() => useChatMessages("sess-1"), {
      wrapper,
    });
    await waitFor(() =>
      expect(messagesHook.result.current.isSuccess).toBe(true),
    );
    expect(messagesHook.result.current.data?.messages).toHaveLength(2);

    const deleteHook = renderHook(() => useDeleteChatSession("u1"), {
      wrapper,
    });
    deleteHook.result.current.mutate("sess-1");
    await waitFor(() => expect(deleteHook.result.current.isSuccess).toBe(true));
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ["chat_sessions", "u1"],
    });
  });
});
