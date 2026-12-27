import { server } from "@/test/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http } from "msw";
import type React from "react";
import { describe, expect, it, vi } from "vitest";
import {
  useBookmarks,
  useDeleteBookmark,
  useToggleBookmark,
} from "./useBookmarks";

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

describe("useBookmarks", () => {
  it("fetches bookmarks for user and book", async () => {
    server.use(
      http.get("/api/bookmarks", () =>
        Response.json({
          bookmarks: [
            {
              id: "bm-10",
              user_id: "u1",
              book_id: "b1",
              page_index: 2,
              chapter_title: "第二章",
              excerpt: "摘录内容",
              created_at: "2026-12-26T00:00:00+00:00",
            },
          ],
        }),
      ),
    );

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useBookmarks("u1", "b1"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.bookmarks).toHaveLength(1);
    expect(result.current.data?.bookmarks[0]?.page_index).toBe(2);
  });

  it("stays idle when userId or bookId is missing", () => {
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useBookmarks("", "b1"), { wrapper });
    expect(result.current.fetchStatus).toBe("idle");
  });

  it("toggles bookmark creation and deletion and supports direct delete", async () => {
    let deletedId = "";
    server.use(
      http.delete("/api/bookmarks/:id", ({ params }) => {
        deletedId = String(params.id);
        return Response.json({ message: "Delete successful" });
      }),
    );

    const { wrapper, queryClient } = makeWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const toggleHook = renderHook(() => useToggleBookmark("u1", "b1"), {
      wrapper,
    });
    toggleHook.result.current.mutate({
      pageIndex: 1,
      chapterTitle: "第一章",
      excerpt: "摘要",
    });
    await waitFor(() => expect(toggleHook.result.current.isSuccess).toBe(true));
    expect(toggleHook.result.current.data?.action).toBe("created");
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ["bookmarks", "u1", "b1"],
    });

    toggleHook.result.current.mutate({
      pageIndex: 1,
      existingBookmark: {
        id: "bm-1",
        user_id: "u1",
        book_id: "b1",
        page_index: 1,
        chapter_title: "第一章",
        excerpt: "摘要",
        created_at: "2026-12-26T00:00:00+00:00",
      },
    });
    await waitFor(() =>
      expect(toggleHook.result.current.data?.action).toBe("deleted"),
    );
    expect(deletedId).toBe("bm-1");

    const deleteHook = renderHook(() => useDeleteBookmark("u1", "b1"), {
      wrapper,
    });
    deleteHook.result.current.mutate("bm-99");
    await waitFor(() => expect(deleteHook.result.current.isSuccess).toBe(true));
    expect(deletedId).toBe("bm-99");
  });
});
