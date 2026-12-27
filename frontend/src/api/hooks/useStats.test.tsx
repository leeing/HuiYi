import { server } from "@/test/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http } from "msw";
import type React from "react";
import { describe, expect, it } from "vitest";
import { useStats } from "./useStats";

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

describe("useStats", () => {
  it("fetches stats for a user", async () => {
    server.use(
      http.get("/api/stats", ({ request }) => {
        const url = new URL(request.url);
        expect(url.searchParams.get("user_id")).toBe("user-1");
        expect(url.searchParams.get("year")).toBeNull();
        return Response.json({
          total_books: 5,
          finished_books: 2,
          reading_books: 2,
          unread_books: 1,
          total_highlights: 12,
          total_chat_sessions: 3,
          total_reading_seconds: 5400,
          total_reading_minutes: 90,
          total_pages_read: 120,
          current_streak_days: 4,
          longest_streak_days: 7,
          active_days: 10,
          calendar: [],
          recent_books: [],
        });
      }),
    );

    const { result } = renderHook(() => useStats("user-1"), {
      wrapper: makeWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.total_books).toBe(5);
    expect(result.current.data?.current_streak_days).toBe(4);
  });

  it("includes year query param when provided", async () => {
    let seenYear: string | null = null;
    server.use(
      http.get("/api/stats", ({ request }) => {
        seenYear = new URL(request.url).searchParams.get("year");
        return Response.json({
          total_books: 1,
          finished_books: 0,
          reading_books: 1,
          unread_books: 0,
          total_highlights: 0,
          total_chat_sessions: 0,
          total_reading_seconds: 0,
          total_reading_minutes: 0,
          total_pages_read: 0,
          current_streak_days: 0,
          longest_streak_days: 0,
          active_days: 0,
          calendar: [],
          recent_books: [],
        });
      }),
    );

    const { result } = renderHook(() => useStats("user-1", 2025), {
      wrapper: makeWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(seenYear).toBe("2025");
  });

  it("does not fetch when userId is empty", () => {
    const { result } = renderHook(() => useStats(""), {
      wrapper: makeWrapper(),
    });
    expect(result.current.fetchStatus).toBe("idle");
    expect(result.current.data).toBeUndefined();
  });
});
