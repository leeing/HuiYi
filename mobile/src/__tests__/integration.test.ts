import { describe, expect, it } from "vitest";
import { createHuiYiClient, type FetchLike } from "../api/client";
import type {
  Book,
  Bookmark,
  ChatMessage,
  ChatSession,
  Highlight,
  LLMConfig,
  ProfileItem,
  PublicBookItem,
  ReadingActivityRequest,
} from "../api/types";

interface ProcessLike {
  env?: Record<string, string | undefined>;
}

const LIVE_API_URL = (
  globalThis as typeof globalThis & { process?: ProcessLike }
).process?.env?.HUIYI_LIVE_API_URL?.trim();

const DEFAULT_BOOK_SEEDS: ReadonlyArray<{ title: string; author: string }> = [
  { title: "红楼梦", author: "曹雪芹" },
  { title: "生育制度", author: "费孝通" },
  { title: "长安的荔枝", author: "马伯庸" },
  { title: "基层女性", author: "王慧玲" },
];

const PUBLIC_BOOK_SEEDS: ReadonlyArray<{
  slug: string;
  title: string;
  author: string;
  era: string;
  category: string;
}> = [
  { slug: "daodejing", title: "道德经", author: "老子", era: "先秦", category: "哲学思想" },
  { slug: "sunzibingfa", title: "孙子兵法", author: "孙武", era: "春秋", category: "兵法史籍" },
  { slug: "lunyu", title: "论语精选", author: "孔子及其弟子", era: "春秋", category: "哲学思想" },
  { slug: "shijing", title: "诗经精选", author: "佚名", era: "先秦", category: "诗词散文" },
  { slug: "shishuoxinyu", title: "世说新语精选", author: "刘义庆", era: "南朝宋", category: "古典文学" },
  { slug: "fushengliuji", title: "浮生六记精选", author: "沈复", era: "清代", category: "古典文学" },
  { slug: "taoanmengyi", title: "陶庵梦忆精选", author: "张岱", era: "明末清初", category: "诗词散文" },
  { slug: "tangshi", title: "唐诗名篇选", author: "李白、杜甫、王维等", era: "唐代", category: "诗词散文" },
  { slug: "meditations", title: "沉思录精选", author: "马可·奥勒留", era: "古罗马", category: "域外经典" },
  { slug: "walden", title: "瓦尔登湖精选", author: "亨利·戴维·梭罗", era: "近代", category: "域外经典" },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function createStatefulMockFetch(): FetchLike {
  let seq = 1;
  const nextId = (prefix: string) => `${prefix}-${seq++}`;
  const nowIso = () => new Date().toISOString();

  const users = new Map<string, { profile: ProfileItem; password: string }>();
  const booksById = new Map<string, Book & { user_id: string }>();
  const publicFileContents = new Map<string, { content: string; toc: Array<{ title: string; char_offset: number; level: number }> }>([
    [
      "daodejing",
      {
        content: "第一章\n道可道，非常道。名可名，非常名。\n第二章\n天下皆知美之为美，斯恶已。",
        toc: [
          { title: "第一章", char_offset: 0, level: 1 },
          { title: "第二章", char_offset: 22, level: 1 },
        ],
      },
    ],
  ]);
  const highlights = new Map<string, Highlight>();
  const bookmarks = new Map<string, Bookmark>();
  const sessions = new Map<string, ChatSession>();
  const messagesBySession = new Map<string, ChatMessage[]>();
  const llmConfigs = new Map<string, LLMConfig>();
  const currentBookByUser = new Map<string, string>();
  const activityByUser = new Map<string, Array<{ date: string; duration_seconds: number; pages_read: number; book_id: string }>>();

  const getOrCreateLlmConfig = (userId: string): LLMConfig => {
    const existing = llmConfigs.get(userId);
    if (existing) return existing;
    const created: LLMConfig = {
      provider: "dashscope",
      base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1",
      api_key_masked: "",
      has_api_key: false,
      has_server_default_key: false,
      model: "qwen-flash-character",
      persona: "warm_companion",
      custom_system_prompt: "",
      providers: [
        {
          id: "dashscope",
          label: "阿里云 DashScope",
          base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1",
          default_model: "qwen-flash-character",
          requires_api_key: true,
        },
        {
          id: "openai",
          label: "OpenAI",
          base_url: "https://api.openai.com/v1",
          default_model: "gpt-4o-mini",
          requires_api_key: true,
        },
      ],
      personas: [
        { id: "warm_companion", label: "温柔知己", description: "温暖书友" },
        { id: "scholar", label: "学术导师", description: "严谨学术" },
      ],
    };
    llmConfigs.set(userId, created);
    return created;
  };

  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const method = (init?.method ?? "GET").toUpperCase();
    const path = url.pathname.replace(/^\/api/, "");
    const rawBody = typeof init?.body === "string" ? init.body : undefined;
    const body = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};

    if (method === "GET" && path === "/app_config") {
      return jsonResponse({
        single_user_mode: false,
        has_default_ai_key: false,
        default_user: null,
      });
    }

    if (method === "GET" && path === "/profiles") {
      return jsonResponse({
        profiles: Array.from(users.values()).map((u) => u.profile),
      });
    }

    if (method === "POST" && path === "/register") {
      const username = String(body.username ?? "");
      const password = String(body.password ?? "");
      if (users.has(username)) {
        return jsonResponse({ detail: "Username taken" }, 400);
      }
      const userId = nextId("user");
      const profile: ProfileItem = {
        user_id: userId,
        username,
        avatar: String(body.avatar ?? "default_avatar_1.svg"),
        signature: String(body.signature ?? ""),
      };
      users.set(username, { profile, password });
      for (const seed of DEFAULT_BOOK_SEEDS) {
        const bookId = nextId("book");
        booksById.set(bookId, {
          id: bookId,
          user_id: userId,
          title: seed.title,
          author: seed.author,
          progress: 0,
          file_type: "txt",
          current_page: 0,
          last_read_at: null,
          source_slug: null,
        });
      }
      return jsonResponse({
        message: "Success",
        user_id: userId,
        avatar: profile.avatar,
        signature: profile.signature,
      });
    }

    if (method === "POST" && path === "/login") {
      const username = String(body.username ?? "");
      const password = String(body.password ?? "");
      const entry = users.get(username);
      if (!entry || entry.password !== password) {
        return jsonResponse({ detail: "Invalid credentials" }, 401);
      }
      return jsonResponse({
        message: "Success",
        user_id: entry.profile.user_id,
        avatar: entry.profile.avatar,
        signature: entry.profile.signature,
      });
    }

    if (method === "GET" && path === "/books") {
      const userId = url.searchParams.get("user_id") ?? "";
      const books = Array.from(booksById.values())
        .filter((b) => b.user_id === userId)
        .map(({ user_id: _uid, ...rest }) => rest);
      return jsonResponse({ books });
    }

    if (method === "GET" && path === "/book_content") {
      const bookId = url.searchParams.get("book_id") ?? "";
      const book = booksById.get(bookId);
      if (!book) return jsonResponse({ detail: "Book not found" }, 404);
      const slug = book.source_slug ?? "";
      const asset = publicFileContents.get(slug) ?? {
        content: `${book.title}\n${book.author}\n示例正文。`,
        toc: [{ title: "第一章", char_offset: 0, level: 1 }],
      };
      return jsonResponse({
        title: book.title,
        author: book.author,
        content: asset.content,
        file_type: book.file_type ?? "txt",
        toc: asset.toc,
        current_page: book.current_page ?? 0,
        progress: book.progress,
      });
    }

    if (method === "DELETE" && path.startsWith("/book/")) {
      const bookId = decodeURIComponent(path.slice("/book/".length));
      if (!booksById.has(bookId)) {
        return jsonResponse({ detail: "Book not found" }, 404);
      }
      booksById.delete(bookId);
      // Intentionally preserve publicFileContents so public books remain reusable.
      return jsonResponse({ message: "Delete successful" });
    }

    if (method === "POST" && path === "/update_current_book") {
      const userId = String(body.user_id ?? "");
      const bookId = String(body.book_id ?? "");
      const book = booksById.get(bookId);
      if (!book) return jsonResponse({ detail: "Book not found" }, 404);
      if (typeof body.progress === "number") book.progress = body.progress;
      if (typeof body.current_page === "number") book.current_page = body.current_page;
      book.last_read_at = nowIso();
      currentBookByUser.set(userId, bookId);
      return jsonResponse({ success: true });
    }

    if (method === "GET" && path === "/public_library") {
      const userId = url.searchParams.get("user_id") ?? "";
      const items: PublicBookItem[] = PUBLIC_BOOK_SEEDS.map((seed) => {
        const existing = Array.from(booksById.values()).find(
          (b) => b.user_id === userId && b.source_slug === seed.slug,
        );
        return {
          ...seed,
          description: `${seed.title}简介`,
          word_count: 1200,
          already_in_shelf: Boolean(existing),
          shelf_book_id: existing?.id ?? null,
        };
      });
      return jsonResponse({
        books: items,
        categories: Array.from(new Set(PUBLIC_BOOK_SEEDS.map((b) => b.category))),
      });
    }

    const addPublicMatch = path.match(/^\/public_library\/([^/]+)\/add$/);
    if (method === "POST" && addPublicMatch?.[1]) {
      const slug = decodeURIComponent(addPublicMatch[1]);
      const userId = String(body.user_id ?? "");
      const seed = PUBLIC_BOOK_SEEDS.find((b) => b.slug === slug);
      if (!seed) return jsonResponse({ detail: "Public book not found" }, 404);
      const existing = Array.from(booksById.values()).find(
        (b) => b.user_id === userId && b.source_slug === slug,
      );
      if (existing) {
        return jsonResponse({
          message: "Already in shelf",
          book_id: existing.id,
          already_existed: true,
        });
      }
      const bookId = nextId("book");
      booksById.set(bookId, {
        id: bookId,
        user_id: userId,
        title: seed.title,
        author: seed.author,
        progress: 0,
        file_type: "txt",
        current_page: 0,
        last_read_at: null,
        source_slug: slug,
      });
      return jsonResponse({
        message: "Added to shelf",
        book_id: bookId,
        already_existed: false,
      });
    }

    if (method === "GET" && path === "/highlights") {
      const userId = url.searchParams.get("user_id") ?? "";
      const bookId = url.searchParams.get("book_id");
      const color = url.searchParams.get("color");
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      const filtered = Array.from(highlights.values()).filter((h) => {
        if (h.user_id !== userId) return false;
        if (bookId && h.book_id !== bookId) return false;
        if (color && h.color !== color) return false;
        if (q && !h.selected_text.toLowerCase().includes(q) && !h.note.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      });
      return jsonResponse({ highlights: filtered });
    }

    if (method === "GET" && path === "/highlights/export") {
      const userId = url.searchParams.get("user_id") ?? "";
      const bookId = url.searchParams.get("book_id");
      const rows = Array.from(highlights.values()).filter(
        (h) => h.user_id === userId && (!bookId || h.book_id === bookId),
      );
      const md = [
        "# 会意阅读笔记",
        ...rows.map((h) => `\n## ${h.book_title}\n> ${h.selected_text}\n\n${h.note}`),
      ].join("\n");
      return new Response(md, {
        status: 200,
        headers: { "Content-Type": "text/markdown; charset=utf-8" },
      });
    }

    if (method === "POST" && path === "/highlights") {
      const bookId = String(body.book_id ?? "");
      const book = booksById.get(bookId);
      if (!book) return jsonResponse({ detail: "Book not found" }, 404);
      const id = nextId("hl");
      const ts = nowIso();
      const created: Highlight = {
        id,
        user_id: String(body.user_id ?? ""),
        book_id: bookId,
        book_title: book.title,
        book_author: book.author,
        selected_text: String(body.selected_text ?? ""),
        note: String(body.note ?? ""),
        color: String(body.color ?? "amber"),
        page_index: Number(body.page_index ?? 0),
        start_offset: Number(body.start_offset ?? 0),
        end_offset: Number(body.end_offset ?? 0),
        chapter_title: String(body.chapter_title ?? ""),
        created_at: ts,
        updated_at: ts,
      };
      highlights.set(id, created);
      return jsonResponse(created);
    }

    if (method === "PATCH" && path.startsWith("/highlights/")) {
      const id = decodeURIComponent(path.slice("/highlights/".length));
      const existing = highlights.get(id);
      if (!existing) return jsonResponse({ detail: "Highlight not found" }, 404);
      if (typeof body.note === "string") existing.note = body.note;
      if (typeof body.color === "string") existing.color = body.color;
      existing.updated_at = nowIso();
      return jsonResponse(existing);
    }

    if (method === "DELETE" && path.startsWith("/highlights/")) {
      const id = decodeURIComponent(path.slice("/highlights/".length));
      if (!highlights.delete(id)) return jsonResponse({ detail: "Highlight not found" }, 404);
      return jsonResponse({ message: "Deleted" });
    }

    if (method === "GET" && path === "/bookmarks") {
      const userId = url.searchParams.get("user_id") ?? "";
      const bookId = url.searchParams.get("book_id") ?? "";
      const list = Array.from(bookmarks.values()).filter(
        (bm) => bm.user_id === userId && bm.book_id === bookId,
      );
      return jsonResponse({ bookmarks: list });
    }

    if (method === "POST" && path === "/bookmarks") {
      const userId = String(body.user_id ?? "");
      const bookId = String(body.book_id ?? "");
      const pageIndex = Number(body.page_index ?? 0);
      const existing = Array.from(bookmarks.values()).find(
        (bm) => bm.user_id === userId && bm.book_id === bookId && bm.page_index === pageIndex,
      );
      if (existing) {
        existing.chapter_title = String(body.chapter_title ?? existing.chapter_title);
        existing.excerpt = String(body.excerpt ?? existing.excerpt);
        return jsonResponse(existing);
      }
      const created: Bookmark = {
        id: nextId("bm"),
        user_id: userId,
        book_id: bookId,
        page_index: pageIndex,
        chapter_title: String(body.chapter_title ?? ""),
        excerpt: String(body.excerpt ?? ""),
        created_at: nowIso(),
      };
      bookmarks.set(created.id, created);
      return jsonResponse(created);
    }

    if (method === "DELETE" && path.startsWith("/bookmarks/")) {
      const id = decodeURIComponent(path.slice("/bookmarks/".length));
      if (!bookmarks.delete(id)) return jsonResponse({ detail: "Bookmark not found" }, 404);
      return jsonResponse({ message: "Deleted" });
    }

    if (method === "GET" && path === "/llm_config") {
      return jsonResponse(getOrCreateLlmConfig(url.searchParams.get("user_id") ?? ""));
    }

    if (method === "PUT" && path === "/llm_config") {
      const userId = String(body.user_id ?? "");
      const current = getOrCreateLlmConfig(userId);
      const updated: LLMConfig = {
        ...current,
        provider: String(body.provider ?? current.provider),
        base_url: typeof body.base_url === "string" ? body.base_url : current.base_url,
        model: typeof body.model === "string" ? body.model : current.model,
        persona: typeof body.persona === "string" ? body.persona : current.persona,
        custom_system_prompt:
          typeof body.custom_system_prompt === "string"
            ? body.custom_system_prompt
            : current.custom_system_prompt,
      };
      llmConfigs.set(userId, updated);
      return jsonResponse(updated);
    }

    if (method === "POST" && path === "/chat") {
      const userId = String(body.user_id ?? "");
      const bookId = typeof body.book_id === "string" ? body.book_id : null;
      const message = String(body.message ?? "");
      const requestedSessionId = typeof body.session_id === "string" ? body.session_id : null;
      const sessionId = requestedSessionId ?? nextId("sess");
      const ts = nowIso();
      const book = bookId ? booksById.get(bookId) : undefined;
      if (!sessions.has(sessionId)) {
        sessions.set(sessionId, {
          id: sessionId,
          user_id: userId,
          book_id: bookId,
          book_title: book?.title ?? null,
          title: message.slice(0, 24),
          message_count: 0,
          created_at: ts,
          updated_at: ts,
        });
        messagesBySession.set(sessionId, []);
      }
      const reply = "AI 功能未配置（缺少 DASHSCOPE_API_KEY，或在「我的 → AI 模型设置」中配置自定义 API Key）";
      const msgs = messagesBySession.get(sessionId)!;
      msgs.push({
        id: nextId("msg"),
        role: "user",
        content: message,
        selected_text: typeof body.selected_text === "string" ? body.selected_text : null,
        created_at: ts,
      });
      const assistantId = nextId("msg");
      msgs.push({
        id: assistantId,
        role: "assistant",
        content: reply,
        selected_text: null,
        created_at: ts,
      });
      const sess = sessions.get(sessionId)!;
      sess.message_count = msgs.length;
      sess.updated_at = ts;
      return jsonResponse({ response: reply, session_id: sessionId, message_id: assistantId });
    }

    if (method === "GET" && path === "/chat/sessions") {
      const userId = url.searchParams.get("user_id") ?? "";
      const bookId = url.searchParams.get("book_id");
      const list = Array.from(sessions.values()).filter(
        (s) => s.user_id === userId && (!bookId || s.book_id === bookId),
      );
      return jsonResponse({ sessions: list });
    }

    const messagesMatch = path.match(/^\/chat\/sessions\/([^/]+)\/messages$/);
    if (method === "GET" && messagesMatch?.[1]) {
      const sessionId = decodeURIComponent(messagesMatch[1]);
      const sess = sessions.get(sessionId);
      if (!sess) return jsonResponse({ detail: "Session not found" }, 404);
      return jsonResponse({
        session_id: sess.id,
        title: sess.title,
        book_id: sess.book_id,
        messages: messagesBySession.get(sessionId) ?? [],
      });
    }

    if (method === "DELETE" && path.startsWith("/chat/sessions/")) {
      const sessionId = decodeURIComponent(path.slice("/chat/sessions/".length));
      if (!sessions.delete(sessionId)) return jsonResponse({ detail: "Session not found" }, 404);
      messagesBySession.delete(sessionId);
      return jsonResponse({ message: "Deleted" });
    }

    if (method === "POST" && path === "/reading_activity") {
      const req = body as unknown as ReadingActivityRequest;
      const readDate = req.read_date ?? nowIso().slice(0, 10);
      const duration = req.duration_seconds ?? 0;
      const pages = req.pages_read ?? 0;
      const list = activityByUser.get(req.user_id) ?? [];
      list.push({ date: readDate, duration_seconds: duration, pages_read: pages, book_id: req.book_id });
      activityByUser.set(req.user_id, list);
      return jsonResponse({
        success: true,
        read_date: readDate,
        duration_seconds: duration,
        pages_read: pages,
      });
    }

    if (method === "GET" && path === "/stats") {
      const userId = url.searchParams.get("user_id") ?? "";
      const userBooks = Array.from(booksById.values()).filter((b) => b.user_id === userId);
      const userActs = activityByUser.get(userId) ?? [];
      const totalSeconds = userActs.reduce((acc, a) => acc + a.duration_seconds, 0);
      const totalPages = userActs.reduce((acc, a) => acc + a.pages_read, 0);
      const finished = userBooks.filter((b) => b.progress >= 100).length;
      const reading = userBooks.filter((b) => b.progress > 0 && b.progress < 100).length;
      const dates = Array.from(new Set(userActs.map((a) => a.date)));
      return jsonResponse({
        total_books: userBooks.length,
        finished_books: finished,
        reading_books: reading,
        unread_books: userBooks.length - finished - reading,
        total_highlights: Array.from(highlights.values()).filter((h) => h.user_id === userId).length,
        total_chat_sessions: Array.from(sessions.values()).filter((s) => s.user_id === userId).length,
        total_reading_seconds: totalSeconds,
        total_reading_minutes: Math.floor(totalSeconds / 60),
        total_pages_read: totalPages,
        current_streak_days: dates.length > 0 ? 1 : 0,
        longest_streak_days: dates.length > 0 ? 1 : 0,
        active_days: dates.length,
        calendar: dates.map((d) => ({
          date: d,
          duration_seconds: userActs.filter((a) => a.date === d).reduce((s, a) => s + a.duration_seconds, 0),
          pages_read: userActs.filter((a) => a.date === d).reduce((s, a) => s + a.pages_read, 0),
          books: [],
        })),
        recent_books: userBooks
          .filter((b) => b.last_read_at !== null)
          .map((b) => ({
            id: b.id,
            title: b.title,
            author: b.author,
            progress: b.progress,
            last_read_at: b.last_read_at ?? null,
          })),
      });
    }

    return jsonResponse({ detail: `Unhandled mock route: ${method} ${path}` }, 404);
  };
}

describe(`HuiYiClient integration (${LIVE_API_URL ? "live" : "mock"})`, () => {
  it("completes the full end-to-end reader lifecycle", async () => {
    const client = LIVE_API_URL
      ? createHuiYiClient(LIVE_API_URL)
      : createHuiYiClient("http://mock.huiyi.local", createStatefulMockFetch());

    const username = `huiyi_it_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const password = "test-password-123";

    // 1. App config
    const appConfig = await client.getAppConfig();
    expect(typeof appConfig.single_user_mode).toBe("boolean");
    expect(typeof appConfig.has_default_ai_key).toBe("boolean");

    // 2. Register & login
    const registered = await client.register({
      username,
      password,
      signature: "读万卷书",
      avatar: "default_avatar_1.svg",
    });
    expect(registered.user_id).toBeTruthy();

    const loggedIn = await client.login({ username, password });
    expect(loggedIn.user_id).toBe(registered.user_id);
    const userId = loggedIn.user_id;

    // 3. Seeded default books & profiles
    const initialBooks = await client.getBooks(userId);
    expect(initialBooks.books).toHaveLength(4);

    const profiles = await client.getProfiles();
    expect(profiles.profiles.some((p) => p.user_id === userId)).toBe(true);

    // 4. Public library & idempotent add
    const library = await client.getPublicLibrary({ userId });
    expect(library.books).toHaveLength(10);
    expect(library.books.some((b) => b.slug === "daodejing")).toBe(true);

    const firstAdd = await client.addPublicBook("daodejing", { user_id: userId });
    expect(firstAdd.book_id).toBeTruthy();
    expect(firstAdd.already_existed).toBe(false);

    const secondAdd = await client.addPublicBook("daodejing", { user_id: userId });
    expect(secondAdd.book_id).toBe(firstAdd.book_id);
    expect(secondAdd.already_existed).toBe(true);

    const bookId = firstAdd.book_id;

    // 5. Book content & TOC
    const bookContent = await client.getBookContent(bookId);
    expect(bookContent.title).toContain("道德经");
    expect(bookContent.content.length).toBeGreaterThan(20);
    expect(Array.isArray(bookContent.toc)).toBe(true);
    expect((bookContent.toc ?? []).length).toBeGreaterThan(0);

    // 6. Highlights CRUD & markdown export
    const createdHighlight = await client.createHighlight({
      user_id: userId,
      book_id: bookId,
      selected_text: "道可道，非常道。",
      note: "开篇总纲",
      color: "amber",
      page_index: 0,
      start_offset: 0,
      end_offset: 8,
      chapter_title: bookContent.toc?.[0]?.title ?? "第一章",
    });
    expect(createdHighlight.id).toBeTruthy();

    const listedHighlights = await client.getHighlights(userId, {
      bookId,
      color: "amber",
      q: "道可道",
    });
    expect(listedHighlights.highlights.some((h) => h.id === createdHighlight.id)).toBe(true);

    const updatedHighlight = await client.updateHighlight(createdHighlight.id, {
      note: "修订批注",
      color: "sage",
    });
    expect(updatedHighlight.note).toBe("修订批注");
    expect(updatedHighlight.color).toBe("sage");

    const markdown = await client.exportHighlightsMarkdown(userId, bookId);
    expect(markdown).toContain("道可道，非常道。");
    expect(markdown).toContain("修订批注");

    await client.deleteHighlight(createdHighlight.id);
    const afterDeleteHighlights = await client.getHighlights(userId, { bookId });
    expect(afterDeleteHighlights.highlights.some((h) => h.id === createdHighlight.id)).toBe(false);

    // 7. Bookmarks CRUD
    const bookmark = await client.upsertBookmark({
      user_id: userId,
      book_id: bookId,
      page_index: 1,
      chapter_title: bookContent.toc?.[0]?.title ?? "第一章",
      excerpt: "名可名，非常名。",
    });
    expect(bookmark.id).toBeTruthy();

    const listedBookmarks = await client.getBookmarks(userId, bookId);
    expect(listedBookmarks.bookmarks.some((bm) => bm.id === bookmark.id)).toBe(true);

    await client.deleteBookmark(bookmark.id);
    const afterDeleteBookmarks = await client.getBookmarks(userId, bookId);
    expect(afterDeleteBookmarks.bookmarks.some((bm) => bm.id === bookmark.id)).toBe(false);

    // 8. Chat sessions & LLM config
    const initialSessions = await client.getChatSessions(userId);
    expect(Array.isArray(initialSessions.sessions)).toBe(true);

    const llmConfig = await client.getLLMConfig(userId);
    expect(llmConfig.providers.length).toBeGreaterThan(0);
    expect(llmConfig.personas.length).toBeGreaterThan(0);

    const updatedLlmConfig = await client.updateLLMConfig({
      user_id: userId,
      provider: llmConfig.provider,
      api_key: null,
      persona: "scholar",
    });
    expect(updatedLlmConfig.persona).toBe("scholar");

    const chatReply = await client.chat({
      message: "请简述《道德经》开篇的思想。",
      user_id: userId,
      book_id: bookId,
    });
    expect(chatReply.response.length).toBeGreaterThan(0);
    expect(chatReply.session_id).toBeTruthy();

    const sessionId = chatReply.session_id!;
    const chatMessages = await client.getChatMessages(sessionId);
    expect(chatMessages.messages.length).toBeGreaterThanOrEqual(2);

    await client.deleteChatSession(sessionId);
    const afterDeleteSessions = await client.getChatSessions(userId);
    expect(afterDeleteSessions.sessions.some((s) => s.id === sessionId)).toBe(false);

    // 9. Reading activity & stats
    const updatedCurrent = await client.updateCurrentBook({
      user_id: userId,
      book_id: bookId,
      progress: 25,
      current_page: 2,
    });
    expect(updatedCurrent.success).toBe(true);

    const activity = await client.recordReadingActivity({
      user_id: userId,
      book_id: bookId,
      duration_seconds: 120,
      pages_read: 3,
    });
    expect(activity.success).toBe(true);
    expect(activity.duration_seconds).toBeGreaterThanOrEqual(120);

    const stats = await client.getStats(userId);
    expect(stats.total_books).toBe(5);
    expect(stats.total_reading_seconds).toBeGreaterThanOrEqual(120);
    expect(stats.total_pages_read).toBeGreaterThanOrEqual(3);
    expect(Array.isArray(stats.calendar)).toBe(true);

    // 10. Cleanup & verify deleting a shelf copy does not unlink the shared public book file
    await client.deleteBook(bookId);
    const afterDeleteBooks = await client.getBooks(userId);
    expect(afterDeleteBooks.books).toHaveLength(4);

    const readded = await client.addPublicBook("daodejing", { user_id: userId });
    expect(readded.already_existed).toBe(false);
    const readdedContent = await client.getBookContent(readded.book_id);
    expect(readdedContent.content.length).toBeGreaterThan(20);
    await client.deleteBook(readded.book_id);
  });
});
