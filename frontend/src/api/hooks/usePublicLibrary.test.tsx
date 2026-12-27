import { server } from "@/test/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http } from "msw";
import type React from "react";
import { describe, expect, it, vi } from "vitest";
import { useAddPublicBook, usePublicLibrary } from "./usePublicLibrary";

function createQueryWrapper(client?: QueryClient) {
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
    Wrapper({ children }: { children: React.ReactNode }) {
      return (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      );
    },
  };
}

describe("usePublicLibrary", () => {
  it("fetches public library catalog with user_id, category, and query params", async () => {
    let capturedUrl = "";
    server.use(
      http.get("/api/public_library", ({ request }) => {
        capturedUrl = request.url;
        return Response.json({
          books: [
            {
              slug: "daodejing",
              title: "道德经",
              author: "老子",
              era: "春秋",
              category: "哲学思想",
              description: "道家经典",
              word_count: 5200,
              already_in_shelf: false,
              shelf_book_id: null,
            },
          ],
          categories: ["哲学思想", "兵法史籍"],
        });
      }),
    );

    const { Wrapper } = createQueryWrapper();
    const { result } = renderHook(
      () => usePublicLibrary("u-1", "哲学思想", " 老子 "),
      { wrapper: Wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.books).toHaveLength(1);
    expect(result.current.data?.books[0]?.slug).toBe("daodejing");

    const parsed = new URL(capturedUrl);
    expect(parsed.searchParams.get("user_id")).toBe("u-1");
    expect(parsed.searchParams.get("category")).toBe("哲学思想");
    expect(parsed.searchParams.get("q")).toBe("老子");
  });

  it("omits category param when category is 全部", async () => {
    let capturedUrl = "";
    server.use(
      http.get("/api/public_library", ({ request }) => {
        capturedUrl = request.url;
        return Response.json({ books: [], categories: ["哲学思想"] });
      }),
    );

    const { Wrapper } = createQueryWrapper();
    const { result } = renderHook(() => usePublicLibrary("u-1", "全部", ""), {
      wrapper: Wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const parsed = new URL(capturedUrl);
    expect(parsed.searchParams.get("category")).toBeNull();
    expect(parsed.searchParams.get("q")).toBeNull();
  });
});

describe("useAddPublicBook", () => {
  it("posts user_id to add endpoint and invalidates publicLibrary and books queries", async () => {
    let capturedSlug = "";
    let capturedBody: unknown = null;
    server.use(
      http.post(
        "/api/public_library/:slug/add",
        async ({ params, request }) => {
          capturedSlug = String(params.slug);
          capturedBody = await request.json();
          return Response.json({
            message: "已加入书架",
            book_id: "book-99",
            already_existed: false,
          });
        },
      ),
    );

    const { queryClient, Wrapper } = createQueryWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useAddPublicBook("u-1"), {
      wrapper: Wrapper,
    });
    result.current.mutate("daodejing");

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(capturedSlug).toBe("daodejing");
    expect(capturedBody).toEqual({ user_id: "u-1" });
    expect(result.current.data?.book_id).toBe("book-99");
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ["publicLibrary"],
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["books", "u-1"] });
  });
});
