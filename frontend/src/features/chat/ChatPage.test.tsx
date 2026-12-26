import type { ChatMessage, ChatRequest, ChatSession } from "@/api/types";
import { server } from "@/test/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

const USER_ID = "00000000-0000-0000-0000-000000000001";

vi.mock("@/app/AuthContext", () => ({
  useAuth: () => ({
    status: "authenticated",
    userId: USER_ID,
    username: "alice",
    avatar: "",
    signature: "",
    login: vi.fn(),
    logout: vi.fn(),
  }),
}));

import ChatPage from "./ChatPage";

const SAMPLE_BOOKS = [
  { id: "book-1", title: "活着", author: "余华", progress: 40 },
  { id: "book-2", title: "沉思录", author: "马可·奥勒留", progress: 15 },
];

const SAMPLE_SESSIONS: ChatSession[] = [
  {
    id: "sess-1",
    user_id: USER_ID,
    book_id: "book-1",
    book_title: "活着",
    title: "福贵的生命观探讨",
    message_count: 4,
    created_at: "2026-12-20T08:00:00+00:00",
    updated_at: "2026-12-21T08:00:00+00:00",
  },
  {
    id: "sess-2",
    user_id: USER_ID,
    book_id: null,
    book_title: null,
    title: "周末阅读书单推荐",
    message_count: 2,
    created_at: "2026-12-22T08:00:00+00:00",
    updated_at: "2026-12-23T08:00:00+00:00",
  },
];

const SESSION_MESSAGES: Record<string, ChatMessage[]> = {
  "sess-1": [
    {
      id: "m-1",
      role: "user",
      content: "如何理解这句话？",
      selected_text: "人是为了活着本身而活着的。",
      created_at: "2026-12-21T08:00:00+00:00",
    },
    {
      id: "m-2",
      role: "assistant",
      content: "它剥离了外在功利，回归生命本身的坚韧。",
      selected_text: null,
      created_at: "2026-12-21T08:00:01+00:00",
    },
  ],
  "sess-2": [
    {
      id: "m-3",
      role: "user",
      content: "推荐两本哲理小书",
      selected_text: null,
      created_at: "2026-12-23T08:00:00+00:00",
    },
    {
      id: "m-4",
      role: "assistant",
      content: "可以读《沉思录》与《瓦尔登湖》。",
      selected_text: null,
      created_at: "2026-12-23T08:00:01+00:00",
    },
  ],
};

function setupChatApi(initialSessions: ChatSession[] = SAMPLE_SESSIONS) {
  let sessions = [...initialSessions];
  const chatPayloads: ChatRequest[] = [];
  const deletedSessionIds: string[] = [];

  server.use(
    http.get("/api/books", () => Response.json({ books: SAMPLE_BOOKS })),
    http.get("/api/chat/sessions", () => Response.json({ sessions })),
    http.get("/api/chat/sessions/:sessionId/messages", ({ params }) => {
      const sid = String(params.sessionId);
      const session = sessions.find((s) => s.id === sid);
      return Response.json({
        session_id: sid,
        title: session?.title ?? "对话",
        book_id: session?.book_id ?? null,
        messages: SESSION_MESSAGES[sid] ?? [],
      });
    }),
    http.post("/api/chat", async ({ request }) => {
      const body = (await request.json()) as ChatRequest;
      chatPayloads.push(body);
      const sessionId = body.session_id ?? "sess-new";
      if (!sessions.some((s) => s.id === sessionId)) {
        sessions = [
          {
            id: sessionId,
            user_id: USER_ID,
            book_id: body.book_id ?? null,
            book_title:
              SAMPLE_BOOKS.find((b) => b.id === body.book_id)?.title ?? null,
            title: body.message.slice(0, 12),
            message_count: 2,
            created_at: "2026-12-26T10:00:00+00:00",
            updated_at: "2026-12-26T10:00:00+00:00",
          },
          ...sessions,
        ];
      }
      return Response.json({
        response: `会意回复：${body.message}`,
        session_id: sessionId,
        message_id: `msg-${chatPayloads.length}`,
      });
    }),
    http.delete("/api/chat/sessions/:sessionId", ({ params }) => {
      const sid = String(params.sessionId);
      deletedSessionIds.push(sid);
      sessions = sessions.filter((s) => s.id !== sid);
      return Response.json({ message: "Delete successful" });
    }),
  );

  return { chatPayloads, deletedSessionIds };
}

function renderChatPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ChatPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ChatPage", () => {
  it("renders empty state, starter chips, AI settings link, and session list", async () => {
    setupChatApi();
    renderChatPage();

    expect(screen.getByText("深度解读模式")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "AI 设置" })).toHaveAttribute(
      "href",
      "/profile?tab=ai",
    );
    expect(
      screen.getByRole("button", { name: "总结我最近在读的书" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "根据我的书架推荐下一本书" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "帮我梳理本书核心思想" }),
    ).toBeInTheDocument();

    expect(await screen.findByText("福贵的生命观探讨")).toBeInTheDocument();
    expect(screen.getByText("4 条")).toBeInTheDocument();
    expect(screen.getByText("周末阅读书单推荐")).toBeInTheDocument();
    expect(screen.getByText("2 条")).toBeInTheDocument();
  });

  it("loads past messages including styled selected_text blockquote when switching sessions", async () => {
    const user = userEvent.setup();
    setupChatApi();
    renderChatPage();

    const sessBtn = await screen.findByRole("button", {
      name: /^福贵的生命观探讨/,
    });
    await user.click(sessBtn);

    expect(await screen.findByText("如何理解这句话？")).toBeInTheDocument();
    expect(screen.getByText(/人是为了活着本身而活着的/)).toBeInTheDocument();
    expect(
      screen.getByText("它剥离了外在功利，回归生命本身的坚韧。"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "福贵的生命观探讨" }),
    ).toBeInTheDocument();
  });

  it("sends a new message with book context, shows thinking bubble, and auto-selects returned session_id for follow-up", async () => {
    const user = userEvent.setup();
    const { chatPayloads } = setupChatApi([]);

    // Delay first chat response briefly so thinking bubble is observable
    let resolveFirst: () => void = () => {};
    const firstGate = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });
    let callCount = 0;
    server.use(
      http.post("/api/chat", async ({ request }) => {
        callCount += 1;
        const body = (await request.json()) as ChatRequest;
        chatPayloads.push(body);
        if (callCount === 1) await firstGate;
        return Response.json({
          response: `AI回答 ${callCount}`,
          session_id: body.session_id ?? "sess-created",
          message_id: `msg-${callCount}`,
        });
      }),
    );

    renderChatPage();

    const bookSelect = screen.getByLabelText("选择书籍上下文");
    await waitFor(() => {
      expect(
        within(bookSelect).getByRole("option", { name: "《活着》" }),
      ).toBeInTheDocument();
    });
    await user.selectOptions(bookSelect, "book-1");

    const composer = screen.getByLabelText("输入消息");
    await user.type(composer, "聊聊福贵{Enter}");

    expect(await screen.findByText("会意正在思考…")).toBeInTheDocument();
    expect(screen.getByText("聊聊福贵")).toBeInTheDocument();
    expect(chatPayloads[0]).toMatchObject({
      user_id: USER_ID,
      message: "聊聊福贵",
      book_id: "book-1",
    });
    expect(chatPayloads[0]?.session_id).toBeUndefined();
    expect(chatPayloads[0]?.book_context).toContain("《活着》");

    resolveFirst();
    expect(await screen.findByText("AI回答 1")).toBeInTheDocument();

    // Follow-up should reuse returned session_id
    await user.type(composer, "还有呢？{Shift>}{Enter}{/Shift}补充一句");
    await user.click(screen.getByRole("button", { name: "发送" }));

    expect(await screen.findByText("AI回答 2")).toBeInTheDocument();
    expect(chatPayloads[1]?.session_id).toBe("sess-created");
    expect(chatPayloads[1]?.message).toBe("还有呢？\n补充一句");
    expect(screen.getByText("聊聊福贵")).toBeInTheDocument();
  });

  it("sends immediately when clicking a quick starter chip", async () => {
    const user = userEvent.setup();
    const { chatPayloads } = setupChatApi([]);
    renderChatPage();

    await user.click(
      screen.getByRole("button", { name: "总结我最近在读的书" }),
    );

    expect(
      await screen.findByText("会意回复：总结我最近在读的书"),
    ).toBeInTheDocument();
    expect(chatPayloads[0]?.message).toBe("总结我最近在读的书");
  });

  it("deletes active session and resets to new empty conversation", async () => {
    const user = userEvent.setup();
    const { deletedSessionIds } = setupChatApi();
    renderChatPage();

    await user.click(
      await screen.findByRole("button", { name: /^周末阅读书单推荐/ }),
    );
    expect(await screen.findByText("推荐两本哲理小书")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "删除对话 周末阅读书单推荐" }),
    );

    await waitFor(() => {
      expect(deletedSessionIds).toContain("sess-2");
      expect(screen.queryByText("周末阅读书单推荐")).not.toBeInTheDocument();
      expect(screen.getByText("深度解读模式")).toBeInTheDocument();
    });
  });

  it("clears current session when clicking 新对话", async () => {
    const user = userEvent.setup();
    setupChatApi();
    renderChatPage();

    await user.click(
      await screen.findByRole("button", { name: /^福贵的生命观探讨/ }),
    );
    expect(await screen.findByText("如何理解这句话？")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /新对话/ }));
    expect(screen.getByText("深度解读模式")).toBeInTheDocument();
    expect(screen.queryByText("如何理解这句话？")).not.toBeInTheDocument();
  });

  it("shows error alert and restores draft when POST /api/chat fails", async () => {
    const user = userEvent.setup();
    setupChatApi([]);
    server.use(
      http.post("/api/chat", () =>
        Response.json({ detail: "AI 服务未配置" }, { status: 400 }),
      ),
    );

    renderChatPage();
    const composer = screen.getByLabelText("输入消息");
    await user.type(composer, "测试失败消息");
    await user.click(screen.getByRole("button", { name: "发送" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("AI 服务未配置");
    expect(composer).toHaveValue("测试失败消息");
  });

  it("shows empty sessions message when user has no history", async () => {
    setupChatApi([]);
    renderChatPage();

    expect(await screen.findByText(/暂无历史对话/)).toBeInTheDocument();
  });
});
