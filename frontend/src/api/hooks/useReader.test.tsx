import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type React from "react";
import { describe, expect, it } from "vitest";
import {
  useBookContent,
  useCurrentBook,
  useRecordReadingActivity,
  useUpdateCurrentBook,
} from "./useReader";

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

describe("useBookContent", () => {
  it("fetches book content for a given bookId", async () => {
    const { result } = renderHook(
      () => useBookContent("00000000-0000-0000-0000-000000000001"),
      {
        wrapper: makeWrapper(),
      },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.title).toBe("测试书籍");
    expect(result.current.data?.content).toContain("第一章");
  });

  it("does not fetch when bookId is empty", () => {
    const { result } = renderHook(() => useBookContent(""), {
      wrapper: makeWrapper(),
    });
    expect(result.current.fetchStatus).toBe("idle");
    expect(result.current.data).toBeUndefined();
  });
});

describe("useCurrentBook", () => {
  it("fetches current book for userId and stays idle when empty", async () => {
    const idleHook = renderHook(() => useCurrentBook(""), {
      wrapper: makeWrapper(),
    });
    expect(idleHook.result.current.fetchStatus).toBe("idle");

    const { result } = renderHook(() => useCurrentBook("u1"), {
      wrapper: makeWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ book_id: null });
  });
});

describe("useUpdateCurrentBook", () => {
  it("sends update and returns success", async () => {
    const { result } = renderHook(() => useUpdateCurrentBook(), {
      wrapper: makeWrapper(),
    });
    result.current.mutate({
      user_id: "00000000-0000-0000-0000-000000000001",
      book_id: "00000000-0000-0000-0000-000000000001",
      current_page: 2,
      progress: 50,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});

describe("useRecordReadingActivity", () => {
  it("posts reading activity payload", async () => {
    const { result } = renderHook(() => useRecordReadingActivity(), {
      wrapper: makeWrapper(),
    });
    result.current.mutate({
      user_id: "u1",
      book_id: "b1",
      duration_seconds: 30,
      pages_read: 0,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.success).toBe(true);
    expect(result.current.data?.duration_seconds).toBe(30);
  });
});
