import { http } from "msw";

export const handlers = [
  http.get("/api/app_config", () =>
    Response.json({
      single_user_mode: false,
      has_default_ai_key: false,
      default_user: null,
    }),
  ),
  http.get("/api/profiles", () =>
    Response.json({
      profiles: [
        {
          user_id: "00000000-0000-0000-0000-000000000001",
          username: "test_user_1",
          avatar: "default_avatar_1.svg",
          signature: "书山有路勤为径",
        },
      ],
    }),
  ),
  http.post("/api/login", () =>
    Response.json({
      message: "ok",
      user_id: "00000000-0000-0000-0000-000000000001",
      avatar: "default_avatar_1.svg",
      signature: "",
    }),
  ),
  http.post("/api/register", () =>
    Response.json({
      message: "ok",
      user_id: "00000000-0000-0000-0000-000000000001",
      avatar: "default_avatar_1.svg",
      signature: "",
    }),
  ),
  http.get("/api/books", () =>
    Response.json({
      books: [
        {
          id: "00000000-0000-0000-0000-000000000001",
          title: "测试书籍",
          author: "测试作者",
          progress: 0,
          file_type: "txt",
          file_size: 1024,
          current_page: 0,
          last_read_at: null,
          source_slug: null,
        },
      ],
    }),
  ),
  http.post("/api/upload", () =>
    Response.json({
      message: "ok",
      book_id: "00000000-0000-0000-0000-000000000001",
    }),
  ),
  http.get("/api/user_profile", () =>
    Response.json({
      username: "test",
      avatar: "default_avatar_1.svg",
      signature: "",
    }),
  ),
  http.patch("/api/user_profile", async ({ request }) => {
    const body = (await request.json()) as Record<string, string | undefined>;
    return Response.json({
      username: body.username ?? "test",
      avatar: body.avatar ?? "default_avatar_1.svg",
      signature: body.signature ?? "",
    });
  }),
  http.get("/api/current_book", () => Response.json({ book_id: null })),
  http.get("/api/book_content", () =>
    Response.json({
      title: "测试书籍",
      author: "测试作者",
      content:
        "第一章 开始\n\n这是第一章的内容，用于测试阅读器分页功能。\n\n第二章 中间\n\n这是第二章的内容，继续测试。",
      file_type: "txt",
      toc: [
        { title: "第一章 开始", char_offset: 0, level: 1 },
        { title: "第二章 中间", char_offset: 30, level: 1 },
      ],
      current_page: 0,
      progress: 0,
    }),
  ),
  http.post("/api/chat", () =>
    Response.json({
      response: "这是一个测试 AI 回复。",
      session_id: "session-1",
      message_id: "msg-1",
    }),
  ),
  http.get("/api/chat/sessions", () => Response.json({ sessions: [] })),
  http.get("/api/chat/sessions/:sessionId/messages", ({ params }) =>
    Response.json({
      session_id: String(params.sessionId),
      title: "测试对话",
      book_id: null,
      messages: [],
    }),
  ),
  http.delete("/api/chat/sessions/:sessionId", () =>
    Response.json({ message: "Delete successful" }),
  ),
  http.get("/api/llm_config", () =>
    Response.json({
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
          id: "deepseek",
          label: "DeepSeek",
          base_url: "https://api.deepseek.com/v1",
          default_model: "deepseek-chat",
          requires_api_key: true,
        },
        {
          id: "openai",
          label: "OpenAI",
          base_url: "https://api.openai.com/v1",
          default_model: "gpt-4o-mini",
          requires_api_key: true,
        },
        {
          id: "moonshot",
          label: "Moonshot Kimi",
          base_url: "https://api.moonshot.cn/v1",
          default_model: "moonshot-v1-8k",
          requires_api_key: true,
        },
        {
          id: "ollama",
          label: "本地 Ollama",
          base_url: "http://localhost:11434/v1",
          default_model: "qwen2.5:7b",
          requires_api_key: false,
        },
        {
          id: "custom",
          label: "自定义 (OpenAI 兼容)",
          base_url: "",
          default_model: "",
          requires_api_key: false,
        },
      ],
      personas: [
        {
          id: "warm_companion",
          label: "温柔知己",
          description: "温暖、富有同理心的阅读伴侣",
        },
        {
          id: "sharp_critic",
          label: "犀利书评人",
          description: "视角独到、直击要害",
        },
        {
          id: "scholar",
          label: "学术导师",
          description: "考据严谨、结构清晰",
        },
        {
          id: "socratic",
          label: "苏格拉底追问",
          description: "以提问启发独立思考",
        },
        {
          id: "custom",
          label: "自定义提示词",
          description: "完全按你的提示词设定角色",
        },
      ],
    }),
  ),
  http.put("/api/llm_config", async ({ request }) => {
    const body = (await request.json()) as Record<string, string | undefined>;
    return Response.json({
      provider: body.provider ?? "dashscope",
      base_url: body.base_url ?? "",
      api_key_masked: body.api_key ? "sk-****test" : "",
      has_api_key: Boolean(body.api_key),
      has_server_default_key: false,
      model: body.model ?? "qwen-flash-character",
      persona: body.persona ?? "warm_companion",
      custom_system_prompt: body.custom_system_prompt ?? "",
      providers: [],
      personas: [],
    });
  }),
  http.post("/api/llm_config/test", () =>
    Response.json({
      ok: true,
      message: "连接成功",
      model: "qwen-flash-character",
      latency_ms: 120,
    }),
  ),
  http.post("/api/update_current_book", () => Response.json({ success: true })),
  http.get("/api/public_library", () =>
    Response.json({
      books: [],
      categories: ["哲学思想", "兵法史籍", "诗词散文", "古典文学", "域外经典"],
    }),
  ),
  http.post("/api/public_library/:slug/add", () =>
    Response.json({
      message: "已加入书架",
      book_id: "00000000-0000-0000-0000-000000000099",
      already_existed: false,
    }),
  ),
  http.get("/api/highlights", () => Response.json({ highlights: [] })),
  http.get(
    "/api/highlights/export",
    () =>
      new Response("# 会意读书笔记\n", {
        headers: { "Content-Type": "text/markdown; charset=utf-8" },
      }),
  ),
  http.post("/api/highlights", async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    return Response.json({
      id: "hl-1",
      user_id: String(body.user_id ?? ""),
      book_id: String(body.book_id ?? ""),
      book_title: "测试书籍",
      book_author: "测试作者",
      selected_text: String(body.selected_text ?? ""),
      note: String(body.note ?? ""),
      color: String(body.color ?? "amber"),
      page_index: Number(body.page_index ?? 0),
      start_offset: Number(body.start_offset ?? 0),
      end_offset: Number(body.end_offset ?? 0),
      chapter_title: String(body.chapter_title ?? ""),
      created_at: "2026-12-26T00:00:00+00:00",
      updated_at: "2026-12-26T00:00:00+00:00",
    });
  }),
  http.patch("/api/highlights/:id", async ({ params, request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    return Response.json({
      id: String(params.id),
      user_id: "00000000-0000-0000-0000-000000000001",
      book_id: "00000000-0000-0000-0000-000000000001",
      book_title: "测试书籍",
      book_author: "测试作者",
      selected_text: "示例原文",
      note: String(body.note ?? ""),
      color: String(body.color ?? "amber"),
      page_index: 0,
      start_offset: 0,
      end_offset: 4,
      chapter_title: "",
      created_at: "2026-12-26T00:00:00+00:00",
      updated_at: "2026-12-26T00:00:00+00:00",
    });
  }),
  http.delete("/api/highlights/:id", () =>
    Response.json({ message: "Delete successful" }),
  ),
  http.get("/api/bookmarks", () => Response.json({ bookmarks: [] })),
  http.post("/api/bookmarks", async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    return Response.json({
      id: "bm-1",
      user_id: String(body.user_id ?? ""),
      book_id: String(body.book_id ?? ""),
      page_index: Number(body.page_index ?? 0),
      chapter_title: String(body.chapter_title ?? ""),
      excerpt: String(body.excerpt ?? ""),
      created_at: "2026-12-26T00:00:00+00:00",
    });
  }),
  http.delete("/api/bookmarks/:id", () =>
    Response.json({ message: "Delete successful" }),
  ),
  http.post("/api/reading_activity", async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    return Response.json({
      success: true,
      read_date: "2026-12-26",
      duration_seconds: Number(body.duration_seconds ?? 0),
      pages_read: Number(body.pages_read ?? 0),
    });
  }),
  http.get("/api/stats", () =>
    Response.json({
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
    }),
  ),
];
