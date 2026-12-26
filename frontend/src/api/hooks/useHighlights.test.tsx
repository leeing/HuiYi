import { server } from "@/test/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http } from "msw";
import type React from "react";
import { describe, expect, it, vi } from "vitest";
import {
  useCreateHighlight,
  useDeleteHighlight,
  useHighlights,
  useUpdateHighlight,
} from "./useHighlights";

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

describe("useHighlights", () => {
  it("fetches highlights scoped to user and optional bookId", async () => {
    let seenUrl = "";
    server.use(
      http.get("/api/highlights", ({ request }) => {
        seenUrl = request.url;
        return Response.json({
          highlights: [
            {
              id: "hl-42",
              user_id: "u1",
              book_id: "b1",
              book_title: "论语",
              book_author: "孔子",
              selected_text: "学而时习之",
              note: "温故知新",
              color: "sage",
              page_index: 1,
              start_offset: 10,
              end_offset: 15,
              chapter_title: "学而第一",
              created_at: "2026-12-26T00:00:00+00:00",
              updated_at: "2026-12-26T00:00:00+00:00",
            },
          ],
        });
      }),
    );

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useHighlights("u1", "b1"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(seenUrl).toContain("user_id=u1");
    expect(seenUrl).toContain("book_id=b1");
    expect(result.current.data?.highlights).toHaveLength(1);
    expect(result.current.data?.highlights[0]?.selected_text).toBe(
      "学而时习之",
    );
  });

  it("stays idle when userId is empty", () => {
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useHighlights(""), { wrapper });
    expect(result.current.fetchStatus).toBe("idle");
  });

  it("creates, updates, and deletes highlights and invalidates queries", async () => {
    const { wrapper, queryClient } = makeWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const createHook = renderHook(() => useCreateHighlight("u1"), { wrapper });
    createHook.result.current.mutate({
      user_id: "u1",
      book_id: "b1",
      selected_text: "不亦说乎",
      note: "感悟",
      color: "amber",
      page_index: 0,
    });
    await waitFor(() => expect(createHook.result.current.isSuccess).toBe(true));
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ["highlights", "u1"],
    });

    const updateHook = renderHook(() => useUpdateHighlight("u1"), { wrapper });
    updateHook.result.current.mutate({
      id: "hl-1",
      data: { note: "新笔记", color: "indigo" },
    });
    await waitFor(() => expect(updateHook.result.current.isSuccess).toBe(true));
    expect(updateHook.result.current.data?.color).toBe("indigo");
    expect(updateHook.result.current.data?.note).toBe("新笔记");

    const deleteHook = renderHook(() => useDeleteHighlight("u1"), { wrapper });
    deleteHook.result.current.mutate("hl-1");
    await waitFor(() => expect(deleteHook.result.current.isSuccess).toBe(true));
    expect(deleteHook.result.current.data?.message).toBe("Delete successful");
  });
});
