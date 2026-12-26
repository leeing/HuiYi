# 会意 (Huiyi) API Reference

Base URL: `http://localhost:8000/api`

完整机器可读契约见 [`docs/openapi.json`](./openapi.json)（FastAPI 自动生成，前端可通过 `pnpm openapi:gen` 同步 TypeScript 类型）。

> **认证与单用户模式说明**
>
> - 本项目定位为个人 / 家庭自部署阅读应用，默认通过请求参数或请求体中的 `user_id` 标识当前读者（前端与移动端将登录态存储在本地持久化存储中）。
> - 当服务端设置环境变量 `SINGLE_USER_MODE=true` 时，`GET /app_config` 会返回 `single_user_mode: true` 并自动创建（如不存在）且返回 `default_user`（用户名由 `SINGLE_USER_NAME` 指定，默认 `会意读者`），客户端可跳过登录页直接进入书架。
> - 非 `/api/*` 路径由 FastAPI 托管前端 SPA（`GET /{full_path}` → `frontend/dist/index.html`），另有 `GET /manifest.json` 提供 PWA 清单。

---

## Auth & Config

| Method | Path | Params / Body | Response | Notes |
|--------|------|---------------|----------|-------|
| GET | `/app_config` | — | `{single_user_mode, has_default_ai_key, default_user?}` | `default_user`: `{user_id, username, avatar, signature} \| null`（仅 `SINGLE_USER_MODE=true` 时非空） |
| GET | `/profiles` | — | `{profiles: [{user_id, username, avatar, signature}]}` | 列出当前实例所有家庭成员 profile，按创建时间升序 |
| POST | `/register` | `{username, password, signature?, avatar?}` | `{message, user_id, avatar, signature}` | 默认 `signature="这个人很懒，什么都没写"`，`avatar="default_avatar_1.svg"`；注册后自动初始化默认书目；重名返回 `400` |
| POST | `/login` | `{username, password}` | `{message, user_id, avatar, signature}` | 校验失败返回 `401` |

---

## Users

| Method | Path | Params / Body | Response | Notes |
|--------|------|---------------|----------|-------|
| GET | `/user_profile` | `?user_id=` | `{username, avatar, signature}` | 不存在返回 `404` |
| PATCH | `/user_profile` | `{user_id, avatar?, signature?, username?}` | `{username, avatar, signature}` | 仅更新传入的非 `null` 字段；用户不存在返回 `404`，重名返回 `409`，非法输入返回 `400` |
| GET | `/current_book` | `?user_id=` | `{book_id, title?, author?}` | 未设置当前书籍时 `book_id` 为 `null` |
| POST | `/update_current_book` | `{user_id, book_id, progress?, current_page?}` | `{success: true}` | 切换当前阅读书籍，并可选同步阅读进度百分比（`progress`）与页码（`current_page`） |

---

## Books

| Method | Path | Params / Body | Response | Notes |
|--------|------|---------------|----------|-------|
| GET | `/books` | `?user_id=` | `{books: [{id, title, author, progress, file_type, file_size, current_page, last_read_at?, source_slug?}]}` | 按添加时间倒序返回用户书架；`file_type` 为 `txt` / `pdf` / `epub` / `mobi` |
| GET | `/book_content` | `?book_id=` | `{title, author, content, file_type, toc, current_page, progress}` | 首次读取时解析正文与目录并缓存至数据库；`toc`: `[{title, char_offset, level}]`；不存在返回 `404` |
| GET | `/book_metadata/{book_id}` | path: `book_id` | `{book_id, title, author, file_type, file_size, metadata?}` | `metadata` 为从源文件提取的原始元数据对象或 `null`；不存在返回 `404` |
| POST | `/upload` | `{user_id, filename, content, author?}` | `{message, book_id}` | 支持 `.txt` / `.pdf` / `.epub` / `.mobi`；`content` 为 Base64 字符串（兼容 `data:...;base64,...` 前缀）；`author` 默认 `"Unknown"`；若文件含元数据会自动回填书名与作者 |
| PATCH | `/book/{book_id}` | path: `book_id`; body: `{title?, author?}` | `{message: "Update successful"}` | 重命名书籍或修改作者；不存在返回 `404` |
| DELETE | `/book/{book_id}` | path: `book_id` | `{message: "Delete successful"}` | 删除书籍记录；非公版书且无其他引用时同步清理磁盘文件；不存在返回 `404` |
| GET | `/book/{book_id}/download` | path: `book_id` | 二进制文件流 (`FileResponse`) | 按原始格式设置 `Content-Type` 与下载文件名；不存在返回 `404` |

---

## Public Library

| Method | Path | Params / Body | Response | Notes |
|--------|------|---------------|----------|-------|
| GET | `/public_library` | `?user_id=&category=&q=` | `{books: [PublicBookItem], categories: [string]}` | 所有查询参数均可选；`category` 传 `"全部"` 或留空返回全部分类；`PublicBookItem`: `{slug, title, author, era, category, description, word_count, already_in_shelf, shelf_book_id?}` |
| POST | `/public_library/{slug}/add` | path: `slug`; body: `{user_id}` | `{message, book_id, already_existed}` | 零拷贝引用 `static/public_books/{slug}.txt` 加入书架，重复加入幂等返回 `already_existed: true`；未知 `slug` 或用户返回 `404` |

---

## Highlights & Bookmarks

| Method | Path | Params / Body | Response | Notes |
|--------|------|---------------|----------|-------|
| GET | `/highlights` | `?user_id=&book_id=&color=&q=` | `{highlights: [HighlightOut]}` | `book_id` / `color` / `q` 可选；`color` 取值：`amber` / `sage` / `rose` / `indigo` |
| GET | `/highlights/export` | `?user_id=&book_id=` | `text/markdown; charset=utf-8` | 导出全部或指定书籍的划线笔记为 Markdown（附件文件名 `huiyi-notes.md`） |
| POST | `/highlights` | `{user_id, book_id, selected_text, note?, color?, page_index?, start_offset?, end_offset?, chapter_title?}` | `HighlightOut` | 默认 `note=""`，`color="amber"`，`page_index=0`，偏移与章节标题均可选；用户或书籍不存在返回 `404` |
| PATCH | `/highlights/{highlight_id}` | path: `highlight_id`; body: `{note?, color?}` | `HighlightOut` | 修改批注文本或高亮色；不存在返回 `404` |
| DELETE | `/highlights/{highlight_id}` | path: `highlight_id` | `{message}` | 删除指定划线；不存在返回 `404` |
| GET | `/bookmarks` | `?user_id=&book_id=` | `{bookmarks: [BookmarkOut]}` | 按 `page_index` 升序返回；`BookmarkOut`: `{id, user_id, book_id, page_index, chapter_title, excerpt, created_at}` |
| POST | `/bookmarks` | `{user_id, book_id, page_index, chapter_title?, excerpt?}` | `BookmarkOut` | 按 `(user_id, book_id, page_index)` 幂等 upsert；用户或书籍不存在返回 `404` |
| DELETE | `/bookmarks/{bookmark_id}` | path: `bookmark_id` | `{message}` | 删除指定书签；不存在返回 `404` |

**`HighlightOut` 结构：**
`{id, user_id, book_id, book_title, book_author, selected_text, note, color, page_index, start_offset, end_offset, chapter_title, created_at, updated_at}`

---

## Chat & LLM Config

| Method | Path | Params / Body | Response | Notes |
|--------|------|---------------|----------|-------|
| POST | `/chat` | `{message, user_id?, book_context?, session_id?, book_id?, selected_text?}` | `{response, session_id?, message_id?}` | 若传入 `user_id`，自动创建或续接 `session_id` 会话并持久化消息，携带最多 20 条历史对话、书架列表、近期 10 条高亮批注及 `book_context`（截断至 5000 字） |
| GET | `/chat/sessions` | `?user_id=&book_id=` | `{sessions: [ChatSessionOut]}` | `book_id` 可选，按最近更新时间倒序；`ChatSessionOut`: `{id, user_id, book_id?, book_title?, title, message_count, created_at, updated_at}` |
| GET | `/chat/sessions/{session_id}/messages` | path: `session_id` | `{session_id, title, book_id?, messages: [ChatMessageOut]}` | 按时间升序返回消息；`ChatMessageOut`: `{id, role, content, selected_text?, created_at}`；会话不存在返回 `404` |
| DELETE | `/chat/sessions/{session_id}` | path: `session_id` | `{message: "Delete successful"}` | 级联删除会话及消息；不存在返回 `404` |
| GET | `/llm_config` | `?user_id=` | `LLMConfigResponse` | 返回用户当前 LLM 配置（Key 已掩码）及内置 `providers` / `personas` 预设列表 |
| PUT | `/llm_config` | `{user_id, provider, base_url?, api_key?, model?, persona?, custom_system_prompt?}` | `LLMConfigResponse` | `api_key` 传 `null` 保留已有 Key，传 `""` 清空；不支持的 `provider` / `persona` 返回 `400` |
| POST | `/llm_config/test` | `{user_id, provider?, base_url?, api_key?, model?}` | `{ok, message, model, latency_ms}` | 使用传入参数（缺省回退至已保存配置或服务端默认 Key）发送探活请求并返回耗时与状态 |

**`LLMConfigResponse` 结构：**
`{provider, base_url, api_key_masked, has_api_key, has_server_default_key, model, persona, custom_system_prompt, providers: [{id, label, base_url, default_model, requires_api_key}], personas: [{id, label, description}]}`

内置 `provider` 预设：`dashscope`（默认 `qwen-flash-character`）、`deepseek`（`deepseek-chat`）、`openai`（`gpt-4o-mini`）、`moonshot`（`moonshot-v1-8k`）、`ollama`（`qwen2.5:7b`，免 Key）、`custom`（任意 OpenAI 兼容端点）。

内置 `persona` 预设：`warm_companion`（温柔知己）、`sharp_critic`（犀利书评人）、`scholar`（学术导师）、`socratic`（苏格拉底追问）、`custom`（自定义提示词）。

---

## Reading Stats

| Method | Path | Params / Body | Response | Notes |
|--------|------|---------------|----------|-------|
| POST | `/reading_activity` | `{user_id, book_id, duration_seconds?, pages_read?, read_date?}` | `{success, read_date, duration_seconds, pages_read}` | 累加指定日期（默认 UTC 当日，`YYYY-MM-DD`）的阅读时长与页数；返回该日累计值；用户不存在返回 `404` |
| GET | `/stats` | `?user_id=&year=` | `StatsResponse` | `year` 可选（默认当前年份）；返回藏书分布、划线与会话总数、阅读总时长、连续阅读天数及全年日历数据；用户不存在返回 `404` |

**`StatsResponse` 结构：**
`{total_books, finished_books, reading_books, unread_books, total_highlights, total_chat_sessions, total_reading_seconds, total_reading_minutes, total_pages_read, current_streak_days, longest_streak_days, active_days, calendar: [{date, duration_seconds, pages_read, books: [{book_id, title}]}], recent_books: [{id, title, author, progress, last_read_at?}]}`
