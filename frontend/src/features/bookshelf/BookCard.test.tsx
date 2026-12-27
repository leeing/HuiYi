import type { Book } from "@/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import BookCard from "./BookCard";

const mockUpdate = vi.fn();
const mockDelete = vi.fn();
const mockDownload = vi.fn();

vi.mock("@/api/hooks/useBooks", () => ({
  useUpdateBook: () => ({
    mutateAsync: mockUpdate,
    isPending: false,
  }),
  useDeleteBook: () => ({
    mutateAsync: mockDelete,
    isPending: false,
  }),
  useDownloadBook: () => mockDownload,
}));

const baseBook: Book = {
  id: "00000000-0000-0000-0000-000000000001",
  title: "红楼梦",
  author: "曹雪芹",
  progress: 42,
  file_type: "epub",
  file_size: 2048,
};

const userId = "00000000-0000-0000-0000-000000000001";

function renderBookCard(book: Book = baseBook) {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <BookCard book={book} userId={userId} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("BookCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders book title and author", () => {
    renderBookCard();
    expect(screen.getByText("红楼梦")).toBeInTheDocument();
    expect(screen.getByText("曹雪芹")).toBeInTheDocument();
  });

  it("shows progress percentage", () => {
    renderBookCard();
    expect(screen.getByText(/42%/)).toBeInTheDocument();
  });

  it("links to the reader page", () => {
    renderBookCard();
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute(
      "href",
      "/reader/00000000-0000-0000-0000-000000000001",
    );
  });

  it("renders reading status indicators, format badge, and file size", () => {
    const { rerender } = renderBookCard();
    expect(screen.getByText("阅读中")).toBeInTheDocument();
    expect(screen.getByText("EPUB")).toBeInTheDocument();
    expect(screen.getByText("2.0 KB")).toBeInTheDocument();

    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <BookCard book={{ ...baseBook, progress: 0 }} userId={userId} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText("未开始")).toBeInTheDocument();

    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <BookCard book={{ ...baseBook, progress: 100 }} userId={userId} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText("已读完")).toBeInTheDocument();
  });

  it("supports download, rename, and delete from the action menu", async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    mockUpdate.mockResolvedValue({ message: "ok" });
    mockDelete.mockResolvedValue({ message: "ok" });

    renderBookCard();

    await user.click(screen.getByRole("button", { name: "更多操作" }));
    await user.click(screen.getByRole("menuitem", { name: "下载" }));
    expect(mockDownload).toHaveBeenCalledWith(baseBook.id);

    await user.click(screen.getByRole("button", { name: "更多操作" }));
    await user.click(screen.getByRole("menuitem", { name: "重命名" }));
    const titleInput = screen.getByPlaceholderText("书名");
    await user.clear(titleInput);
    await user.type(titleInput, "石头记");
    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(mockUpdate).toHaveBeenCalledWith({
      bookId: baseBook.id,
      payload: { title: "石头记", author: "曹雪芹" },
    });

    await user.click(screen.getByRole("button", { name: "更多操作" }));
    await user.click(screen.getByRole("menuitem", { name: "删除" }));
    expect(confirmSpy).toHaveBeenCalled();
    expect(mockDelete).toHaveBeenCalledWith(baseBook.id);

    confirmSpy.mockRestore();
  });
});
