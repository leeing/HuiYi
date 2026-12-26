import type { Highlight } from "@/api/types";
import { server } from "@/test/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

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

import NotesPage from "./NotesPage";

const SAMPLE_BOOKS = [
  {
    id: "book-1",
    title: "活着",
    author: "余华",
    progress: 45,
  },
  {
    id: "book-2",
    title: "沉思录",
    author: "马可·奥勒留",
    progress: 20,
  },
];

const SAMPLE_HIGHLIGHTS: Highlight[] = [
  {
    id: "hl-1",
    user_id: USER_ID,
    book_id: "book-1",
    book_title: "活着",
    book_author: "余华",
    selected_text:
      "人是为了活着本身而活着的，而不是为了活着之外的任何事物而活着。",
    note: "非常纯粹的生命观。",
    color: "amber",
    page_index: 3,
    start_offset: 10,
    end_offset: 38,
    chapter_title: "第一章",
    created_at: "2026-12-20T08:00:00+00:00",
    updated_at: "2026-12-21T08:00:00+00:00",
  },
  {
    id: "hl-2",
    user_id: USER_ID,
    book_id: "book-2",
    book_title: "沉思录",
    book_author: "马可·奥勒留",
    selected_text: "痛苦不来自于事物本身，而来自于你对事物的判断。",
    note: "",
    color: "sage",
    page_index: 12,
    start_offset: 5,
    end_offset: 28,
    chapter_title: "卷四",
    created_at: "2026-12-22T09:30:00+00:00",
    updated_at: "2026-12-22T09:30:00+00:00",
  },
];

function setupHighlightsApi(initial: Highlight[] = SAMPLE_HIGHLIGHTS) {
  let store = [...initial];
  server.use(
    http.get("/api/books", () => Response.json({ books: SAMPLE_BOOKS })),
    http.get("/api/highlights", ({ request }) => {
      const url = new URL(request.url);
      const bookId = url.searchParams.get("book_id");
      const color = url.searchParams.get("color");
      const q = url.searchParams.get("q")?.trim().toLowerCase();

      const filtered = store.filter((h) => {
        if (bookId && h.book_id !== bookId) return false;
        if (color && h.color !== color) return false;
        if (q) {
          const hay =
            `${h.selected_text} ${h.note} ${h.chapter_title} ${h.book_title}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      return Response.json({ highlights: filtered });
    }),
    http.patch("/api/highlights/:id", async ({ params, request }) => {
      const body = (await request.json()) as { note?: string };
      const target = store.find((h) => h.id === String(params.id));
      if (!target)
        return Response.json({ detail: "Not found" }, { status: 404 });
      const updated = {
        ...target,
        note: body.note ?? target.note,
        updated_at: "2026-12-26T10:00:00+00:00",
      };
      store = store.map((h) => (h.id === target.id ? updated : h));
      return Response.json(updated);
    }),
    http.delete("/api/highlights/:id", ({ params }) => {
      store = store.filter((h) => h.id !== String(params.id));
      return Response.json({ message: "Delete successful" });
    }),
  );
  return { getStore: () => store };
}

function renderNotesPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <NotesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("NotesPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders highlights list, header count badge, metadata, and jump links", async () => {
    setupHighlightsApi();
    renderNotesPage();

    expect(
      screen.getByRole("heading", { name: "划线与笔记" }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/非常纯粹的生命观/)).toBeInTheDocument();
    expect(screen.getByText("共 2 条")).toBeInTheDocument();
    expect(screen.getByText("第一章")).toBeInTheDocument();
    expect(screen.getByText("第 4 页")).toBeInTheDocument();
    expect(screen.getByText("第 13 页")).toBeInTheDocument();

    const jumpLinks = screen.getAllByRole("link", { name: /跳转阅读/ });
    expect(jumpLinks).toHaveLength(2);
    expect(jumpLinks[0]).toHaveAttribute("href", "/reader/book-1?page=3");
    expect(jumpLinks[1]).toHaveAttribute("href", "/reader/book-2?page=12");

    const cards = screen.getAllByRole("article");
    expect(cards[0]).toHaveAttribute("data-color", "amber");
    expect(cards[1]).toHaveAttribute("data-color", "sage");
  });

  it("filters highlights by book, color, and keyword search", async () => {
    const user = userEvent.setup();
    setupHighlightsApi();
    renderNotesPage();

    await screen.findByText("共 2 条");

    // Filter by book
    const bookSelect = screen.getByLabelText("筛选书籍");
    await waitFor(() => {
      expect(
        within(bookSelect).getByRole("option", { name: "《沉思录》" }),
      ).toBeInTheDocument();
    });
    await user.selectOptions(bookSelect, "book-2");

    await waitFor(() => {
      expect(screen.getByText("共 1 条")).toBeInTheDocument();
    });
    expect(screen.getByText(/痛苦不来自于事物本身/)).toBeInTheDocument();
    expect(screen.queryByText(/非常纯粹的生命观/)).not.toBeInTheDocument();

    // Reset book filter and filter by color
    await user.selectOptions(bookSelect, "");
    await waitFor(() => {
      expect(screen.getByText("共 2 条")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "青竹" }));
    await waitFor(() => {
      expect(screen.getByText("共 1 条")).toBeInTheDocument();
    });
    expect(screen.getByText(/痛苦不来自于事物本身/)).toBeInTheDocument();

    // Filter by non-matching color shows filtered empty state + clear button
    await user.click(screen.getByRole("button", { name: "胭脂" }));
    expect(
      await screen.findByText("没有找到符合条件的划线或笔记"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "清除筛选" }));
    await waitFor(() => {
      expect(screen.getByText("共 2 条")).toBeInTheDocument();
    });

    // Keyword search
    const searchInput = screen.getByLabelText("搜索原文或笔记");
    await user.type(searchInput, "纯粹");
    await waitFor(() => {
      expect(screen.getByText("共 1 条")).toBeInTheDocument();
    });
    expect(screen.getByText(/非常纯粹的生命观/)).toBeInTheDocument();
  });

  it("supports inline note editing with cancel and save", async () => {
    const user = userEvent.setup();
    let patchBody: unknown = null;
    setupHighlightsApi();
    server.use(
      http.patch("/api/highlights/:id", async ({ params, request }) => {
        patchBody = await request.json();
        return Response.json({
          ...SAMPLE_HIGHLIGHTS[0],
          id: String(params.id),
          note: (patchBody as { note: string }).note,
        });
      }),
    );

    renderNotesPage();
    await screen.findByText(/非常纯粹的生命观/);

    const firstCard = screen.getAllByRole("article")[0];
    expect(firstCard).toBeDefined();
    if (!firstCard) return;

    // Cancel discards edits
    await user.click(
      within(firstCard).getByRole("button", { name: "编辑笔记" }),
    );
    const textarea = screen.getByLabelText("编辑笔记内容");
    await user.clear(textarea);
    await user.type(textarea, "临时草稿");
    await user.click(screen.getByRole("button", { name: "取消" }));
    expect(screen.getByText(/非常纯粹的生命观/)).toBeInTheDocument();
    expect(patchBody).toBeNull();

    // Save calls PATCH
    await user.click(
      within(firstCard).getByRole("button", { name: "编辑笔记" }),
    );
    const editBox = screen.getByLabelText("编辑笔记内容");
    await user.clear(editBox);
    await user.type(editBox, "更新后的深刻感悟");
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(patchBody).toEqual({ note: "更新后的深刻感悟" });
    });
  });

  it("deletes a highlight and refreshes list", async () => {
    const user = userEvent.setup();
    const deletedIds: string[] = [];
    setupHighlightsApi();
    let store = [...SAMPLE_HIGHLIGHTS];
    server.use(
      http.get("/api/highlights", () => Response.json({ highlights: store })),
      http.delete("/api/highlights/:id", ({ params }) => {
        deletedIds.push(String(params.id));
        store = store.filter((h) => h.id !== String(params.id));
        return Response.json({ message: "Delete successful" });
      }),
    );

    renderNotesPage();
    await screen.findByText("共 2 条");

    const firstCard = screen.getAllByRole("article")[0];
    if (!firstCard) return;
    await user.click(within(firstCard).getByRole("button", { name: "删除" }));

    await waitFor(() => {
      expect(deletedIds).toContain("hl-1");
      expect(screen.getByText("共 1 条")).toBeInTheDocument();
    });
  });

  it("triggers Markdown export download with active book filter", async () => {
    const user = userEvent.setup();
    let exportedUrl = "";
    setupHighlightsApi();
    server.use(
      http.get("/api/highlights/export", ({ request }) => {
        exportedUrl = request.url;
        return new Response("# 会意读书笔记\n\n> 测试导出内容\n", {
          headers: { "Content-Type": "text/markdown; charset=utf-8" },
        });
      }),
    );

    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    const createObjectURLMock = vi.fn(() => "blob:huiyi-export-url");
    const revokeObjectURLMock = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      value: createObjectURLMock,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: revokeObjectURLMock,
      writable: true,
      configurable: true,
    });
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    try {
      renderNotesPage();
      await screen.findByText("共 2 条");

      const bookSelect = screen.getByLabelText("筛选书籍");
      await waitFor(() => {
        expect(
          within(bookSelect).getByRole("option", { name: "《活着》" }),
        ).toBeInTheDocument();
      });
      await user.selectOptions(bookSelect, "book-1");

      await user.click(screen.getByRole("button", { name: /导出 Markdown/ }));

      await waitFor(() => {
        expect(anchorClickSpy).toHaveBeenCalledTimes(1);
      });
      expect(exportedUrl).toContain(`user_id=${USER_ID}`);
      expect(exportedUrl).toContain("book_id=book-1");
      expect(createObjectURLMock).toHaveBeenCalledTimes(1);
      expect(revokeObjectURLMock).toHaveBeenCalledWith("blob:huiyi-export-url");
    } finally {
      Object.defineProperty(URL, "createObjectURL", {
        value: originalCreateObjectURL,
        writable: true,
        configurable: true,
      });
      Object.defineProperty(URL, "revokeObjectURL", {
        value: originalRevokeObjectURL,
        writable: true,
        configurable: true,
      });
    }
  });

  it("renders warm empty state guiding users to highlight while reading", async () => {
    setupHighlightsApi([]);
    renderNotesPage();

    expect(await screen.findByText("尚无划线与笔记")).toBeInTheDocument();
    expect(screen.getByText(/在阅读时选中触动你的文字/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "前往书架阅读" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("renders error state and recovers on retry", async () => {
    const user = userEvent.setup();
    let shouldFail = true;
    server.use(
      http.get("/api/books", () => Response.json({ books: SAMPLE_BOOKS })),
      http.get("/api/highlights", () => {
        if (shouldFail) {
          return Response.json({ detail: "服务暂时不可用" }, { status: 500 });
        }
        return Response.json({ highlights: SAMPLE_HIGHLIGHTS });
      }),
    );

    renderNotesPage();
    expect(await screen.findByText("服务暂时不可用")).toBeInTheDocument();

    shouldFail = false;
    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText("共 2 条")).toBeInTheDocument();
  });
});
