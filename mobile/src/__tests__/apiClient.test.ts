import { describe, expect, it, vi } from "vitest";
import { ApiError, createHuiYiClient, HuiYiClient, normalizeBaseUrl } from "../api/client";

function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockTextResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
}

describe("normalizeBaseUrl", () => {
  it("trims whitespace, adds http scheme, and strips trailing slashes and /api", () => {
    expect(normalizeBaseUrl("  192.168.1.20:8000/  ")).toBe("http://192.168.1.20:8000");
    expect(normalizeBaseUrl("https://huiyi.example.com/api/")).toBe("https://huiyi.example.com");
    expect(normalizeBaseUrl("https://huiyi.example.com///")).toBe("https://huiyi.example.com");
  });

  it("throws on empty string", () => {
    expect(() => normalizeBaseUrl("   ")).toThrow("服务器地址不能为空");
  });
});

describe("HuiYiClient", () => {
  it("handles config, auth, and profile endpoints", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(
        mockJsonResponse({
          single_user_mode: false,
          has_default_ai_key: true,
          default_user: null,
        }),
      )
      .mockResolvedValueOnce(mockJsonResponse({ profiles: [] }))
      .mockResolvedValueOnce(
        mockJsonResponse({
          message: "ok",
          user_id: "u1",
          avatar: "default_avatar_1.svg",
          signature: "读好书",
        }),
      )
      .mockResolvedValueOnce(
        mockJsonResponse({
          message: "registered",
          user_id: "u2",
          avatar: "default_avatar_2.svg",
          signature: "新读者",
        }),
      )
      .mockResolvedValueOnce(
        mockJsonResponse({
          username: "alice",
          avatar: "default_avatar_1.svg",
          signature: "hi",
        }),
      )
      .mockResolvedValueOnce(
        mockJsonResponse({
          username: "alice",
          avatar: "default_avatar_3.svg",
          signature: "updated",
        }),
      );

    const client = createHuiYiClient("https://books.local/api/", fetchMock);
    expect(client.baseUrl).toBe("https://books.local");

    await expect(client.getAppConfig()).resolves.toMatchObject({ has_default_ai_key: true });
    await expect(client.getProfiles()).resolves.toEqual({ profiles: [] });
    await expect(client.login({ username: "alice", password: "pw" })).resolves.toMatchObject({
      user_id: "u1",
    });
    await expect(client.register({ username: "bob", password: "pw" })).resolves.toMatchObject({
      user_id: "u2",
    });
    await expect(client.getUserProfile("u1")).resolves.toMatchObject({ username: "alice" });
    await expect(
      client.updateUserProfile({ user_id: "u1", avatar: "default_avatar_3.svg", signature: "updated" }),
    ).resolves.toMatchObject({ avatar: "default_avatar_3.svg" });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "https://books.local/api/app_config",
      expect.objectContaining({ headers: { "Content-Type": "application/json" } }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      5,
      "https://books.local/api/user_profile?user_id=u1",
      expect.any(Object),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      6,
      "https://books.local/api/user_profile",
      expect.objectContaining({ method: "PATCH" }),
    );
  });

  it("handles books, current book, and public library endpoints", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(mockJsonResponse({ books: [] }))
      .mockResolvedValueOnce(
        mockJsonResponse({ title: "论语", author: "孔子", content: "学而时习之", toc: [] }),
      )
      .mockResolvedValueOnce(
        mockJsonResponse({ book_id: "b1", title: "论语", author: "孔子", file_type: "txt", file_size: 120 }),
      )
      .mockResolvedValueOnce(mockJsonResponse({ message: "uploaded", book_id: "b2" }))
      .mockResolvedValueOnce(mockJsonResponse({ message: "updated" }))
      .mockResolvedValueOnce(mockJsonResponse({ message: "deleted" }))
      .mockResolvedValueOnce(mockJsonResponse({ book_id: "b1", title: "论语" }))
      .mockResolvedValueOnce(mockJsonResponse({ success: true }))
      .mockResolvedValueOnce(mockJsonResponse({ books: [], categories: ["哲学"] }))
      .mockResolvedValueOnce(
        mockJsonResponse({ message: "added", book_id: "b3", already_existed: false }),
      );

    const client = new HuiYiClient("http://localhost:8000", fetchMock);
    await client.getBooks("u1");
    await client.getBookContent("b1");
    await client.getBookMetadata("b1");
    await client.uploadBook({ user_id: "u1", filename: "test.txt", content: "YWJj" });
    await client.updateBook("b1", { title: "论语注" });
    await client.deleteBook("b1");
    await client.getCurrentBook("u1");
    await client.updateCurrentBook({ user_id: "u1", book_id: "b1", progress: 42, current_page: 5 });
    await client.getPublicLibrary({ userId: "u1", category: "哲学", q: "老子" });
    await client.addPublicBook("dao-de-jing", { user_id: "u1" });

    expect(fetchMock).toHaveBeenNthCalledWith(
      9,
      "http://localhost:8000/api/public_library?user_id=u1&category=%E5%93%B2%E5%AD%A6&q=%E8%80%81%E5%AD%90",
      expect.any(Object),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      10,
      "http://localhost:8000/api/public_library/dao-de-jing/add",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("handles highlights, markdown export, and bookmarks", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(mockJsonResponse({ highlights: [] }))
      .mockResolvedValueOnce(mockJsonResponse({ id: "h1", selected_text: "道可道" }))
      .mockResolvedValueOnce(mockJsonResponse({ id: "h1", note: "批注" }))
      .mockResolvedValueOnce(mockJsonResponse({ message: "deleted" }))
      .mockResolvedValueOnce(mockTextResponse("# 会意笔记\n\n> 道可道"))
      .mockResolvedValueOnce(mockJsonResponse({ bookmarks: [] }))
      .mockResolvedValueOnce(mockJsonResponse({ id: "bm1", page_index: 3 }))
      .mockResolvedValueOnce(mockJsonResponse({ message: "deleted" }));

    const client = new HuiYiClient("http://127.0.0.1:8000", fetchMock);
    await client.getHighlights("u1", { bookId: "b1", color: "amber", q: "道" });
    await client.createHighlight({ user_id: "u1", book_id: "b1", selected_text: "道可道" });
    await client.updateHighlight("h1", { note: "批注" });
    await client.deleteHighlight("h1");
    const md = await client.exportHighlightsMarkdown("u1", "b1");
    expect(md).toContain("# 会意笔记");
    await client.getBookmarks("u1", "b1");
    await client.upsertBookmark({ user_id: "u1", book_id: "b1", page_index: 3 });
    await client.deleteBookmark("bm1");

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "http://127.0.0.1:8000/api/highlights?user_id=u1&book_id=b1&color=amber&q=%E9%81%93",
      expect.any(Object),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      5,
      "http://127.0.0.1:8000/api/highlights/export?user_id=u1&book_id=b1",
      expect.any(Object),
    );
  });

  it("handles chat sessions, LLM config, activity, and stats", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(mockJsonResponse({ response: "你好", session_id: "s1", message_id: "m1" }))
      .mockResolvedValueOnce(mockJsonResponse({ sessions: [] }))
      .mockResolvedValueOnce(mockJsonResponse({ session_id: "s1", title: "新对话", book_id: null, messages: [] }))
      .mockResolvedValueOnce(mockJsonResponse({ message: "deleted" }))
      .mockResolvedValueOnce(mockJsonResponse({ provider: "dashscope", providers: [], personas: [] }))
      .mockResolvedValueOnce(mockJsonResponse({ provider: "openai", providers: [], personas: [] }))
      .mockResolvedValueOnce(mockJsonResponse({ ok: true, message: "ok", model: "gpt-4o-mini", latency_ms: 120 }))
      .mockResolvedValueOnce(mockJsonResponse({ success: true, read_date: "2026-12-26", duration_seconds: 30, pages_read: 2 }))
      .mockResolvedValueOnce(mockJsonResponse({ total_books: 5, calendar: [], recent_books: [] }));

    const client = new HuiYiClient("http://127.0.0.1:8000", fetchMock);
    await client.chat({ message: "你好", user_id: "u1", book_id: "b1" });
    await client.getChatSessions("u1", "b1");
    await client.getChatMessages("s1");
    await client.deleteChatSession("s1");
    await client.getLLMConfig("u1");
    await client.updateLLMConfig({ user_id: "u1", provider: "openai", api_key: null });
    await client.testLLMConfig({ user_id: "u1", provider: "openai" });
    await client.recordReadingActivity({ user_id: "u1", book_id: "b1", duration_seconds: 30, pages_read: 2 });
    await client.getStats("u1", 2026);

    expect(fetchMock).toHaveBeenNthCalledWith(
      6,
      "http://127.0.0.1:8000/api/llm_config",
      expect.objectContaining({ method: "PUT" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      9,
      "http://127.0.0.1:8000/api/stats?user_id=u1&year=2026",
      expect.any(Object),
    );
  });

  it("throws ApiError with parsed detail or HTTP status fallback", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(mockJsonResponse({ detail: "用户名或密码错误" }, 401))
      .mockResolvedValueOnce(new Response("not json", { status: 502 }));

    const client = new HuiYiClient("http://127.0.0.1:8000", fetchMock);

    await expect(client.login({ username: "a", password: "b" })).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
      detail: "用户名或密码错误",
    });

    try {
      await client.getAppConfig();
      expect.fail("expected ApiError");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).status).toBe(502);
      expect((err as ApiError).detail).toBe("HTTP 502");
    }
  });
});
