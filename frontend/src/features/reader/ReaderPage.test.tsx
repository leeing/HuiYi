import { AuthContext } from "@/app/AuthContext";
import { server } from "@/test/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import type React from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import ReaderPage from "./ReaderPage";

function makeWrapper(options?: {
  initialEntry?: string;
  userId?: string;
}) {
  const initialEntry = options?.initialEntry ?? "/reader/1";
  const userId = options?.userId;
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    const router = (
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/reader/:bookId" element={children} />
        </Routes>
      </MemoryRouter>
    );
    return (
      <QueryClientProvider client={queryClient}>
        {userId ? (
          <AuthContext.Provider
            value={{
              status: "authenticated",
              userId,
              username: "测试读者",
              avatar: "default_avatar_1.svg",
              signature: "",
              isSingleUserMode: false,
              login: vi.fn(),
              logout: vi.fn(),
              updateProfile: vi.fn(),
            }}
          >
            {router}
          </AuthContext.Provider>
        ) : (
          router
        )}
      </QueryClientProvider>
    );
  };
}

function makeLongContent(): string {
  const p0 = `第一章 启程\n\n${"春风拂面而来。".repeat(120)}`;
  const p1 = `第二章 独行\n\n${"山高水长路远。".repeat(120)}`;
  const p2 = `第三章 归途\n\n${"明月照耀归心。".repeat(120)}`;
  return `${p0}\n\n${p1}\n\n${p2}`;
}

describe("ReaderPage", () => {
  it("shows loading state initially", () => {
    render(<ReaderPage />, { wrapper: makeWrapper() });
    expect(screen.getByText(/加载中/)).toBeInTheDocument();
  });

  it("renders book title after content loads", async () => {
    render(<ReaderPage />, { wrapper: makeWrapper() });
    expect(await screen.findByText("测试书籍")).toBeInTheDocument();
  });

  it("renders the first page of content", async () => {
    render(<ReaderPage />, { wrapper: makeWrapper() });
    const matches = await screen.findAllByText(/第一章/);
    expect(matches.length).toBeGreaterThan(0);
  });

  it("renders the TOC sidebar", async () => {
    render(<ReaderPage />, { wrapper: makeWrapper() });
    expect(
      await screen.findByRole("navigation", { name: /目录/ }),
    ).toBeInTheDocument();
  });

  it("shows settings button in header", async () => {
    render(<ReaderPage />, { wrapper: makeWrapper() });
    expect(
      await screen.findByRole("button", { name: /设置/ }),
    ).toBeInTheDocument();
  });

  it("shows error state when content fails to load", async () => {
    server.use(
      http.get("/api/book_content", () => new Response(null, { status: 500 })),
    );
    render(<ReaderPage />, { wrapper: makeWrapper() });
    expect(await screen.findByText(/加载失败/)).toBeInTheDocument();
  });

  it("restores saved current_page without overwriting it back to 0", async () => {
    const updatePayloads: Record<string, unknown>[] = [];
    const content = makeLongContent();
    server.use(
      http.get("/api/book_content", () =>
        Response.json({
          title: "长篇测试",
          author: "作者",
          content,
          file_type: "txt",
          toc: [
            { title: "第一章 启程", char_offset: 0, level: 1 },
            { title: "第二章 独行", char_offset: 860, level: 1 },
          ],
          current_page: 2,
          progress: 67,
        }),
      ),
      http.post("/api/update_current_book", async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        updatePayloads.push(body);
        return Response.json({ success: true });
      }),
    );

    render(<ReaderPage />, {
      wrapper: makeWrapper({ userId: "u1" }),
    });

    await waitFor(() => {
      expect(screen.getByText(/^3 \/ \d+$/)).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(updatePayloads.length).toBeGreaterThan(0);
    });
    expect(updatePayloads.every((p) => p.current_page !== 0)).toBe(true);
    expect(updatePayloads[0]?.current_page).toBe(2);
  });

  it("prefers valid ?page= query param over saved current_page", async () => {
    const content = makeLongContent();
    server.use(
      http.get("/api/book_content", () =>
        Response.json({
          title: "长篇测试",
          author: "作者",
          content,
          file_type: "txt",
          toc: [],
          current_page: 2,
          progress: 67,
        }),
      ),
    );

    render(<ReaderPage />, {
      wrapper: makeWrapper({ initialEntry: "/reader/1?page=1", userId: "u1" }),
    });

    await waitFor(() => {
      expect(screen.getByText(/^2 \/ \d+$/)).toBeInTheDocument();
    });
  });

  it("toggles bookmark and shows highlights/bookmarks inside NotesDrawer", async () => {
    let bookmarkList = [
      {
        id: "bm-existing",
        user_id: "u1",
        book_id: "1",
        page_index: 1,
        chapter_title: "第二章 中间",
        excerpt: "第二页摘录",
        created_at: "2026-12-26T00:00:00+00:00",
      },
    ];
    server.use(
      http.get("/api/highlights", () =>
        Response.json({
          highlights: [
            {
              id: "hl-10",
              user_id: "u1",
              book_id: "1",
              book_title: "测试书籍",
              book_author: "测试作者",
              selected_text: "这是第一章的内容",
              note: "开篇批注",
              color: "sage",
              page_index: 0,
              start_offset: 0,
              end_offset: 8,
              chapter_title: "第一章 开始",
              created_at: "2026-12-26T00:00:00+00:00",
              updated_at: "2026-12-26T00:00:00+00:00",
            },
          ],
        }),
      ),
      http.get("/api/bookmarks", () =>
        Response.json({ bookmarks: bookmarkList }),
      ),
      http.post("/api/bookmarks", async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        const created = {
          id: "bm-new",
          user_id: String(body.user_id ?? ""),
          book_id: String(body.book_id ?? ""),
          page_index: Number(body.page_index ?? 0),
          chapter_title: String(body.chapter_title ?? ""),
          excerpt: String(body.excerpt ?? ""),
          created_at: "2026-12-26T00:00:00+00:00",
        };
        bookmarkList = [...bookmarkList, created];
        return Response.json(created);
      }),
    );

    render(<ReaderPage />, {
      wrapper: makeWrapper({ userId: "u1" }),
    });

    const highlightBtn = await screen.findByRole("button", {
      name: /划线笔记：开篇批注/,
    });
    expect(highlightBtn).toBeInTheDocument();

    // Open highlight popover by clicking highlight in reader text
    await userEvent.click(highlightBtn);
    expect(
      await screen.findByRole("dialog", { name: "编辑划线笔记" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "取消" }));

    // Toggle bookmark on page 0
    await userEvent.click(screen.getByRole("button", { name: "书签" }));
    expect(
      await screen.findByRole("button", { name: "已加书签" }),
    ).toBeInTheDocument();

    // Open notes drawer and verify highlight and bookmark tabs
    await userEvent.click(screen.getByRole("button", { name: "笔记" }));
    expect(await screen.findByText("开篇批注")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: /书签/ }));
    expect(await screen.findByText("第二页摘录")).toBeInTheDocument();
  });

  it("supports inline book search and jumping to matching pages", async () => {
    const content = makeLongContent();
    server.use(
      http.get("/api/book_content", () =>
        Response.json({
          title: "长篇测试",
          author: "作者",
          content,
          file_type: "txt",
          toc: [],
          current_page: 0,
          progress: 0,
        }),
      ),
    );

    render(<ReaderPage />, { wrapper: makeWrapper({ userId: "u1" }) });
    await screen.findByText("长篇测试");

    await userEvent.click(screen.getByRole("button", { name: "搜索" }));
    const searchInput = screen.getByLabelText("搜索书内内容");
    await userEvent.type(searchInput, "明月照耀归心");

    expect(await screen.findByText(/匹配 2 页/)).toBeInTheDocument();
    const matches = await screen.findAllByText("明月照耀归心");
    expect(matches.length).toBeGreaterThan(0);

    await userEvent.click(screen.getByRole("button", { name: "下一处匹配" }));
    expect(await screen.findByText(/^4 \/ \d+$/)).toBeInTheDocument();
  });

  it("records reading activity on unmount when elapsed >= 5s", async () => {
    const activityPayloads: Record<string, unknown>[] = [];
    server.use(
      http.post("/api/reading_activity", async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        activityPayloads.push(body);
        return Response.json({
          success: true,
          read_date: "2026-12-26",
          duration_seconds: Number(body.duration_seconds ?? 0),
          pages_read: 0,
        });
      }),
    );

    let fakeNow = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, "now").mockImplementation(() => fakeNow);
    try {
      const { unmount } = render(<ReaderPage />, {
        wrapper: makeWrapper({ userId: "u1" }),
      });
      await screen.findByText("测试书籍");
      fakeNow += 12_000;
      unmount();

      await waitFor(() => {
        expect(activityPayloads).toHaveLength(1);
      });
      expect(activityPayloads[0]).toMatchObject({
        user_id: "u1",
        book_id: "1",
        duration_seconds: 12,
      });
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("opens multi-turn AI drawer from header 会意 button", async () => {
    render(<ReaderPage />, { wrapper: makeWrapper({ userId: "u1" }) });
    await screen.findByText("测试书籍");

    await userEvent.click(screen.getByRole("button", { name: "会意" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText(/会意伴读 · AI 解读/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "总结这段" }));
    expect(
      await screen.findByText("这是一个测试 AI 回复。"),
    ).toBeInTheDocument();
  });
});
