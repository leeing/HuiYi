import { server } from "@/test/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import PublicLibraryPage from "./PublicLibraryPage";

vi.mock("@/app/AuthContext", () => ({
  useAuth: () => ({
    status: "authenticated",
    userId: "u-1",
    username: "alice",
    avatar: "",
    signature: "",
    isSingleUserMode: false,
    login: vi.fn(),
    logout: vi.fn(),
    updateProfile: vi.fn(),
  }),
}));

const sampleCatalog = [
  {
    slug: "daodejing",
    title: "道德经",
    author: "老子",
    era: "春秋",
    category: "哲学思想",
    description: "道可道，非常道。阐述宇宙本源与处世智慧。",
    word_count: 5200,
    already_in_shelf: false,
    shelf_book_id: null,
  },
  {
    slug: "lunyu",
    title: "论语",
    author: "孔子及其弟子",
    era: "先秦",
    category: "哲学思想",
    description: "儒家经典语录体著作。",
    word_count: 14000,
    already_in_shelf: true,
    shelf_book_id: "shelf-lunyu",
  },
];

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <PublicLibraryPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("PublicLibraryPage", () => {
  it("renders Oriental header, categories, cards with metadata, and shelf states", async () => {
    server.use(
      http.get("/api/public_library", () =>
        Response.json({
          books: sampleCatalog,
          categories: ["哲学思想", "兵法史籍"],
        }),
      ),
    );

    renderPage();
    expect(screen.getByText("公版经典书库")).toBeInTheDocument();
    expect(screen.getByText(/零重复存储/)).toBeInTheDocument();

    expect(await screen.findByText("道德经")).toBeInTheDocument();
    expect(screen.getByText("春秋")).toBeInTheDocument();
    expect(screen.getByText("约 5.2 千字")).toBeInTheDocument();
    expect(screen.getByText("约 1.4 万字")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "全部" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: "兵法史籍" })).toBeInTheDocument();

    expect(
      screen.getByRole("link", { name: "已在书架 · 去阅读" }),
    ).toHaveAttribute("href", "/reader/shelf-lunyu");
    expect(
      screen.getByRole("button", { name: "一键加入书架" }),
    ).toBeInTheDocument();
  });

  it("filters by category tab and search query", async () => {
    const requestedUrls: string[] = [];
    server.use(
      http.get("/api/public_library", ({ request }) => {
        requestedUrls.push(request.url);
        const url = new URL(request.url);
        const category = url.searchParams.get("category");
        const q = url.searchParams.get("q");
        if (q === "无结果") {
          return Response.json({
            books: [],
            categories: ["哲学思想", "兵法史籍"],
          });
        }
        return Response.json({
          books:
            category === "兵法史籍"
              ? []
              : sampleCatalog.filter((b) =>
                  q ? b.title.includes(q) || b.author.includes(q) : true,
                ),
          categories: ["哲学思想", "兵法史籍"],
        });
      }),
    );

    const user = userEvent.setup();
    renderPage();
    await screen.findByText("道德经");

    await user.click(screen.getByRole("tab", { name: "兵法史籍" }));
    expect(await screen.findByText("未找到匹配的公版书籍")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "清除筛选" }));
    await screen.findByText("道德经");

    const search = screen.getByPlaceholderText("搜索书名、作者或简介…");
    await user.type(search, "无结果");
    expect(await screen.findByText("未找到匹配的公版书籍")).toBeInTheDocument();

    expect(
      requestedUrls.some((u) => u.includes("category=%E5%85%B5%E6%B3%95")),
    ).toBe(true);
  });

  it("adds a public book to the shelf and shows success feedback", async () => {
    let added = false;
    server.use(
      http.get("/api/public_library", () =>
        Response.json({
          books: sampleCatalog.map((b) =>
            b.slug === "daodejing" && added
              ? { ...b, already_in_shelf: true, shelf_book_id: "book-ddj" }
              : b,
          ),
          categories: ["哲学思想"],
        }),
      ),
      http.post("/api/public_library/:slug/add", () => {
        added = true;
        return Response.json({
          message: "已加入书架",
          book_id: "book-ddj",
          already_existed: false,
        });
      }),
    );

    const user = userEvent.setup();
    renderPage();
    const addButton = await screen.findByRole("button", {
      name: "一键加入书架",
    });
    await user.click(addButton);

    expect(await screen.findByText("《道德经》已加入书架")).toBeInTheDocument();
    await waitFor(() => {
      const links = screen.getAllByRole("link", { name: "已在书架 · 去阅读" });
      expect(links).toHaveLength(2);
    });
  });

  it("renders error state and retries on click", async () => {
    let fail = true;
    server.use(
      http.get("/api/public_library", () => {
        if (fail) {
          return Response.json({ detail: "boom" }, { status: 500 });
        }
        return Response.json({
          books: sampleCatalog,
          categories: ["哲学思想"],
        });
      }),
    );

    const user = userEvent.setup();
    renderPage();
    expect(
      await screen.findByText("公版书库加载失败，请稍后重试"),
    ).toBeInTheDocument();

    fail = false;
    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText("道德经")).toBeInTheDocument();
  });
});
