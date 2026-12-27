import type { BooksResponse, CurrentBookResponse } from "@/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

let mockBooksState: {
  data: BooksResponse | undefined;
  isLoading: boolean;
  isError: boolean;
  refetch: ReturnType<typeof vi.fn>;
};

let mockCurrentBookState: {
  data: CurrentBookResponse | undefined;
};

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

vi.mock("@/api/hooks/useBooks", () => ({
  useBooks: () => mockBooksState,
  useCurrentBook: () => mockCurrentBookState,
  useUploadBook: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
  useUpdateBook: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
  useDeleteBook: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
  useDownloadBook: () => vi.fn(),
}));

import BookshelfPage from "./BookshelfPage";

const sampleBooks: BooksResponse = {
  books: [
    {
      id: "1",
      title: "红楼梦",
      author: "曹雪芹",
      progress: 30,
      file_type: "epub",
      file_size: 20480,
    },
    {
      id: "2",
      title: "西游记",
      author: "吴承恩",
      progress: 0,
      file_type: "txt",
      file_size: 10240,
    },
    {
      id: "3",
      title: "道德经",
      author: "老子",
      progress: 100,
      file_type: "pdf",
      file_size: 5120,
    },
  ],
};

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <BookshelfPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("BookshelfPage", () => {
  beforeEach(() => {
    mockBooksState = {
      data: sampleBooks,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    };
    mockCurrentBookState = { data: { book_id: null } };
  });

  it("renders the user's books and toolbar actions without duplicate logout header", () => {
    renderPage();
    expect(screen.getByText("我的书籍")).toBeInTheDocument();
    expect(screen.getByText("红楼梦")).toBeInTheDocument();
    expect(screen.getByText("西游记")).toBeInTheDocument();
    expect(screen.getByText("道德经")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /上传/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /逛逛公版书库/ })).toHaveAttribute(
      "href",
      "/library",
    );
    expect(screen.queryByRole("button", { name: "退出" })).toBeNull();
  });

  it("renders continue reading hero card when current book exists", () => {
    mockCurrentBookState = { data: { book_id: "1" } };
    renderPage();
    const hero = screen.getByRole("region", { name: "继续阅读" });
    expect(within(hero).getByText("红楼梦")).toBeInTheDocument();
    expect(within(hero).getByText("曹雪芹")).toBeInTheDocument();
    expect(within(hero).getByText("已读 30%")).toBeInTheDocument();
    expect(
      within(hero).getByRole("link", { name: "继续阅读 →" }),
    ).toHaveAttribute("href", "/reader/1");
  });

  it("opens upload modal when upload button is clicked", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: /上传/i }));
    expect(screen.getByText(/上传书籍/i)).toBeInTheDocument();
  });

  it("filters books by search query, reading status, and file format", async () => {
    const user = userEvent.setup();
    renderPage();

    const searchInput = screen.getByPlaceholderText("搜索书名或作者…");
    await user.type(searchInput, "吴承恩");
    expect(screen.getByText("西游记")).toBeInTheDocument();
    expect(screen.queryByText("红楼梦")).toBeNull();

    await user.clear(searchInput);
    await user.click(screen.getByRole("button", { name: "已读完" }));
    expect(screen.getByText("道德经")).toBeInTheDocument();
    expect(screen.queryByText("西游记")).toBeNull();

    await user.click(screen.getByRole("button", { name: "全部" }));
    await user.selectOptions(screen.getByLabelText("按格式筛选"), "epub");
    expect(screen.getByText("红楼梦")).toBeInTheDocument();
    expect(screen.queryByText("道德经")).toBeNull();

    await user.selectOptions(screen.getByLabelText("按格式筛选"), "mobi");
    expect(screen.getByText("没有找到符合条件的书籍")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "重置筛选" }));
    expect(screen.getByText("红楼梦")).toBeInTheDocument();
  });

  it("renders empty, loading, and error states", () => {
    mockBooksState = {
      data: { books: [] },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    };
    const { rerender } = renderPage();
    expect(screen.getByText("书架还是空的")).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: /逛逛公版书库/ })[0],
    ).toHaveAttribute("href", "/library");

    mockBooksState = {
      data: undefined,
      isLoading: true,
      isError: false,
      refetch: vi.fn(),
    };
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <BookshelfPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText("加载中…")).toBeInTheDocument();

    mockBooksState = {
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: vi.fn(),
    };
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <BookshelfPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText("加载失败，请刷新重试")).toBeInTheDocument();
  });
});
