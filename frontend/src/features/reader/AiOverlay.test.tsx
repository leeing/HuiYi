import { server } from "@/test/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import type React from "react";
import { describe, expect, it, vi } from "vitest";
import AiOverlay from "./AiOverlay";

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

describe("AiOverlay", () => {
  it("renders the selected text in the dialog", () => {
    render(
      <AiOverlay
        selectedText="这段话很难理解"
        bookContext="第一章"
        onClose={vi.fn()}
      />,
      { wrapper: makeWrapper() },
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("这段话很难理解")).toBeInTheDocument();
  });

  it("shows AI response after loading", async () => {
    render(
      <AiOverlay
        selectedText="这段话很难理解"
        bookContext="第一章"
        onClose={vi.fn()}
      />,
      { wrapper: makeWrapper() },
    );
    expect(
      await screen.findByText("这是一个测试 AI 回复。"),
    ).toBeInTheDocument();
  });

  it("calls onClose when close button is clicked", async () => {
    const onClose = vi.fn();
    render(<AiOverlay selectedText="文字" bookContext="" onClose={onClose} />, {
      wrapper: makeWrapper(),
    });
    await userEvent.click(screen.getByRole("button", { name: /关闭/ }));
    expect(onClose).toHaveBeenCalled();
  });

  it("supports multi-turn follow-up with session_id persistence and saving note", async () => {
    const requests: Record<string, unknown>[] = [];
    server.use(
      http.post("/api/chat", async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        requests.push(body);
        return Response.json({
          response: requests.length === 1 ? "首轮解读回复" : "追问后的深入回复",
          session_id: "sess-multi",
          message_id: `msg-${requests.length}`,
        });
      }),
    );

    const onSaveNote = vi.fn();
    render(
      <AiOverlay
        selectedText="上善若水"
        bookContext="道德经"
        userId="u1"
        bookId="b1"
        onSaveNote={onSaveNote}
        onClose={vi.fn()}
      />,
      { wrapper: makeWrapper() },
    );

    expect(await screen.findByText("首轮解读回复")).toBeInTheDocument();
    expect(requests[0]?.user_id).toBe("u1");
    expect(requests[0]?.book_id).toBe("b1");

    await userEvent.click(screen.getByRole("button", { name: "存为笔记" }));
    expect(onSaveNote).toHaveBeenCalledWith("上善若水", "首轮解读回复");

    const input = screen.getByLabelText("继续追问");
    await userEvent.type(input, "能举个现代例子吗？");
    await userEvent.click(screen.getByRole("button", { name: "发送" }));

    expect(await screen.findByText("追问后的深入回复")).toBeInTheDocument();
    expect(requests[1]?.session_id).toBe("sess-multi");
    expect(requests[1]?.message).toBe("能举个现代例子吗？");
  });

  it("supports quick prompt chips, new conversation, and past sessions toggle", async () => {
    server.use(
      http.get("/api/chat/sessions", () =>
        Response.json({
          sessions: [
            {
              id: "sess-old",
              user_id: "u1",
              book_id: "b1",
              book_title: "论语",
              title: "旧对话标题",
              message_count: 2,
              created_at: "2026-12-26T00:00:00+00:00",
              updated_at: "2026-12-26T00:00:00+00:00",
            },
          ],
        }),
      ),
      http.get("/api/chat/sessions/:sessionId/messages", () =>
        Response.json({
          session_id: "sess-old",
          title: "旧对话标题",
          book_id: "b1",
          messages: [
            {
              id: "old-1",
              role: "user",
              content: "历史问题",
              selected_text: null,
              created_at: "2026-12-26T00:00:00+00:00",
            },
            {
              id: "old-2",
              role: "assistant",
              content: "历史回答",
              selected_text: null,
              created_at: "2026-12-26T00:00:00+00:00",
            },
          ],
        }),
      ),
    );

    render(
      <AiOverlay
        selectedText=""
        bookContext="论语"
        userId="u1"
        bookId="b1"
        onClose={vi.fn()}
      />,
      { wrapper: makeWrapper() },
    );

    // No auto-fire when selectedText is empty
    expect(screen.getByText(/向会意提问关于《论语》/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "历史对话" }));
    expect(await screen.findByText("旧对话标题")).toBeInTheDocument();

    await userEvent.click(screen.getByText("旧对话标题"));
    expect(await screen.findByText("历史回答")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "新对话" }));
    await waitFor(() =>
      expect(screen.queryByText("历史回答")).not.toBeInTheDocument(),
    );

    await userEvent.click(screen.getByRole("button", { name: "总结这段" }));
    expect(
      await screen.findByText("这是一个测试 AI 回复。"),
    ).toBeInTheDocument();
  });

  it("positions dialog below the reader header and closes on backdrop click", async () => {
    const onClose = vi.fn();
    render(<AiOverlay selectedText="" bookContext="论语" onClose={onClose} />, {
      wrapper: makeWrapper(),
    });

    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("top-14");
    expect(dialog.className).toContain("sm:top-16");
    expect(dialog.className).toContain("md:top-16");
    expect(dialog.className).not.toContain("inset-0");
    expect(dialog.className).not.toContain("m-auto");
    expect(dialog.className).not.toContain("md:inset-y-4");

    const backdrop = screen.getByRole("button", { name: "收起伴读" });
    expect(backdrop.className).toContain("top-14");
    await userEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
