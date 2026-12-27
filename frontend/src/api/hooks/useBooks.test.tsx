import { server } from "@/test/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http } from "msw";
import type React from "react";
import { describe, expect, it, vi } from "vitest";
import {
  useBooks,
  useCurrentBook,
  useDeleteBook,
  useUpdateBook,
  useUploadBook,
} from "./useBooks";

function makeWrapper(client?: QueryClient) {
  const queryClient =
    client ??
    new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
  return {
    queryClient,
    Wrapper: function Wrapper({ children }: { children: React.ReactNode }) {
      return (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      );
    },
  };
}

describe("useBooks", () => {
  it("exports as a function", () => {
    expect(typeof useBooks).toBe("function");
  });

  it("fetches books for a user", async () => {
    const { Wrapper } = makeWrapper();
    const { result } = renderHook(
      () => useBooks("00000000-0000-0000-0000-000000000001"),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.books).toHaveLength(1);
    expect(result.current.data?.books[0]?.title).toBe("测试书籍");
  });

  it("does not fetch when userId is empty", () => {
    const { Wrapper } = makeWrapper();
    const { result } = renderHook(() => useBooks(""), { wrapper: Wrapper });
    expect(result.current.fetchStatus).toBe("idle");
    expect(result.current.data).toBeUndefined();
  });
});

describe("useCurrentBook", () => {
  it("fetches current book for a user", async () => {
    server.use(
      http.get("/api/current_book", () =>
        Response.json({
          book_id: "book-1",
          title: "红楼梦",
          author: "曹雪芹",
        }),
      ),
    );
    const { Wrapper } = makeWrapper();
    const { result } = renderHook(() => useCurrentBook("u-1"), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.book_id).toBe("book-1");
    expect(result.current.data?.title).toBe("红楼梦");
  });

  it("stays idle when userId is empty", () => {
    const { Wrapper } = makeWrapper();
    const { result } = renderHook(() => useCurrentBook(""), {
      wrapper: Wrapper,
    });
    expect(result.current.fetchStatus).toBe("idle");
  });
});

describe("useUploadBook", () => {
  it("exports as a function", () => {
    expect(typeof useUploadBook).toBe("function");
  });

  it("uploads a book and returns book_id", async () => {
    const { Wrapper } = makeWrapper();
    const { result } = renderHook(
      () => useUploadBook("00000000-0000-0000-0000-000000000001"),
      { wrapper: Wrapper },
    );
    result.current.mutate({ filename: "test.txt", content: "aGVsbG8=" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.book_id).toBe(
      "00000000-0000-0000-0000-000000000001",
    );
  });
});

describe("useUpdateBook and useDeleteBook", () => {
  it("patches book metadata and invalidates books and metadata queries", async () => {
    server.use(
      http.patch("/api/book/:bookId", () =>
        Response.json({ message: "updated" }),
      ),
    );
    const { queryClient, Wrapper } = makeWrapper();
    const spy = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useUpdateBook("u-1"), {
      wrapper: Wrapper,
    });
    result.current.mutate({
      bookId: "b-1",
      payload: { title: "新书名", author: "新作者" },
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(spy).toHaveBeenCalledWith({ queryKey: ["books", "u-1"] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["book-metadata", "b-1"] });
  });

  it("deletes book and invalidates books, currentBook, and publicLibrary", async () => {
    server.use(
      http.delete("/api/book/:bookId", () =>
        Response.json({ message: "deleted" }),
      ),
    );
    const { queryClient, Wrapper } = makeWrapper();
    const spy = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useDeleteBook("u-1"), {
      wrapper: Wrapper,
    });
    result.current.mutate("b-1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(spy).toHaveBeenCalledWith({ queryKey: ["books", "u-1"] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["currentBook", "u-1"] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["publicLibrary"] });
  });
});
