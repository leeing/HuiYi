import { ApiError, apiClient } from "@/api/client";
import type {
  BooksResponse,
  Highlight,
  HighlightColor,
  HighlightListResponse,
  HighlightUpdateRequest,
} from "@/api/types";
import { useAuth } from "@/app/AuthContext";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";

interface ColorMeta {
  value: HighlightColor;
  label: string;
  barClass: string;
  dotClass: string;
  softBgClass: string;
  ringClass: string;
  textClass: string;
}

const HIGHLIGHT_COLORS: readonly ColorMeta[] = [
  {
    value: "amber",
    label: "琥珀",
    barClass: "bg-[#C88A2E]",
    dotClass: "bg-[#C88A2E]",
    softBgClass: "bg-[#C88A2E]/10",
    ringClass: "ring-[#C88A2E]/40",
    textClass: "text-[#8F5F17]",
  },
  {
    value: "sage",
    label: "青竹",
    barClass: "bg-[#5E826B]",
    dotClass: "bg-[#5E826B]",
    softBgClass: "bg-[#5E826B]/10",
    ringClass: "ring-[#5E826B]/40",
    textClass: "text-[#3F5F4B]",
  },
  {
    value: "rose",
    label: "胭脂",
    barClass: "bg-[#B85C5C]",
    dotClass: "bg-[#B85C5C]",
    softBgClass: "bg-[#B85C5C]/10",
    ringClass: "ring-[#B85C5C]/40",
    textClass: "text-[#8C3D3D]",
  },
  {
    value: "indigo",
    label: "靛青",
    barClass: "bg-[#4F6B8A]",
    dotClass: "bg-[#4F6B8A]",
    softBgClass: "bg-[#4F6B8A]/10",
    ringClass: "ring-[#4F6B8A]/40",
    textClass: "text-[#374F69]",
  },
] as const;

const DEFAULT_COLOR_META: ColorMeta = HIGHLIGHT_COLORS[0] ?? {
  value: "amber",
  label: "琥珀",
  barClass: "bg-[#C88A2E]",
  dotClass: "bg-[#C88A2E]",
  softBgClass: "bg-[#C88A2E]/10",
  ringClass: "ring-[#C88A2E]/40",
  textClass: "text-[#8F5F17]",
};

function getColorMeta(color: string): ColorMeta {
  return (
    HIGHLIGHT_COLORS.find((item) => item.value === color) ?? DEFAULT_COLOR_META
  );
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export default function NotesPage() {
  const auth = useAuth();
  const userId = auth.status === "authenticated" ? auth.userId : "";
  const queryClient = useQueryClient();

  const [selectedBookId, setSelectedBookId] = useState("");
  const [selectedColor, setSelectedColor] = useState<"" | HighlightColor>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNote, setEditingNote] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const booksQuery = useQuery({
    queryKey: ["books", userId],
    queryFn: () =>
      apiClient<BooksResponse>(`/books?user_id=${encodeURIComponent(userId)}`),
    enabled: userId.length > 0,
  });

  const trimmedSearch = searchQuery.trim();
  const highlightsQuery = useQuery({
    queryKey: [
      "highlights",
      userId,
      selectedBookId,
      selectedColor,
      trimmedSearch,
    ],
    queryFn: () => {
      const params = new URLSearchParams({ user_id: userId });
      if (selectedBookId) params.set("book_id", selectedBookId);
      if (selectedColor) params.set("color", selectedColor);
      if (trimmedSearch) params.set("q", trimmedSearch);
      return apiClient<HighlightListResponse>(
        `/highlights?${params.toString()}`,
      );
    },
    enabled: userId.length > 0,
    placeholderData: keepPreviousData,
  });

  const updateNoteMutation = useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) => {
      const payload: HighlightUpdateRequest = { note };
      return apiClient<Highlight>(`/highlights/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      setEditingId(null);
      setEditingNote("");
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ["highlights", userId] });
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiError ? err.detail : "保存笔记失败，请稍后重试",
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient<{ message: string }>(`/highlights/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
    onSuccess: (_, id) => {
      if (editingId === id) {
        setEditingId(null);
        setEditingNote("");
      }
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ["highlights", userId] });
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiError ? err.detail : "删除划线失败，请稍后重试",
      );
    },
  });

  const highlights = highlightsQuery.data?.highlights ?? [];
  const books = booksQuery.data?.books ?? [];
  const hasFilters = Boolean(selectedBookId || selectedColor || trimmedSearch);

  function startEditing(highlight: Highlight) {
    setActionError(null);
    setEditingId(highlight.id);
    setEditingNote(highlight.note);
  }

  function cancelEditing() {
    setActionError(null);
    setEditingId(null);
    setEditingNote("");
  }

  function handleSaveNote(id: string) {
    updateNoteMutation.mutate({ id, note: editingNote });
  }

  function clearFilters() {
    setSelectedBookId("");
    setSelectedColor("");
    setSearchQuery("");
  }

  async function handleExportMarkdown() {
    if (!userId || isExporting) return;
    setActionError(null);
    setIsExporting(true);
    try {
      const params = new URLSearchParams({ user_id: userId });
      if (selectedBookId) params.set("book_id", selectedBookId);
      const response = await fetch(
        `/api/highlights/export?${params.toString()}`,
      );
      if (!response.ok) {
        let detail = `HTTP ${response.status}`;
        try {
          const body = (await response.json()) as { detail?: string };
          if (body.detail) detail = body.detail;
        } catch {
          // ignore non-JSON error body
        }
        throw new Error(detail);
      }
      const markdown = await response.text();
      const blob = new Blob([markdown], {
        type: "text/markdown;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "huiyi-notes.md";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionError(
        err instanceof Error && err.message
          ? `导出失败：${err.message}`
          : "导出 Markdown 失败，请稍后重试",
      );
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div className="min-h-screen bg-xuan-paper text-ink-dark">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-ink-dark/10 bg-xuan-paper/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="rounded-lg px-2 py-1 text-sm text-ink-dark/55 transition hover:bg-ink-dark/5 hover:text-ink-dark"
            >
              ← 书架
            </Link>
            <span className="h-4 w-px bg-ink-dark/15" aria-hidden="true" />
            <h1 className="font-serif text-xl font-semibold tracking-wide text-ink-dark">
              划线与笔记
            </h1>
            <span className="rounded-full border border-warm-red/20 bg-warm-red/10 px-2.5 py-0.5 text-xs font-medium text-warm-red">
              共 {highlights.length} 条
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              void handleExportMarkdown();
            }}
            disabled={!userId || isExporting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-warm-red/30 bg-white px-4 py-2 text-sm font-medium text-warm-red shadow-sm transition hover:bg-warm-red hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden="true"
            >
              <path
                d="M10 3v9m0 0l-3.5-3.5M10 12l3.5-3.5M4 14.5v1a1.5 1.5 0 001.5 1.5h9a1.5 1.5 0 001.5-1.5v-1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {isExporting ? "导出中…" : "导出 Markdown"}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Filter bar */}
        <section
          aria-label="筛选划线与笔记"
          className="mb-6 flex flex-col gap-3 rounded-2xl border border-ink-dark/10 bg-white/80 p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <select
              aria-label="筛选书籍"
              value={selectedBookId}
              onChange={(e) => setSelectedBookId(e.target.value)}
              className="rounded-xl border border-ink-dark/15 bg-xuan-paper/60 px-3 py-2 text-sm text-ink-dark outline-none transition focus:border-warm-red/50 focus:ring-2 focus:ring-warm-red/10"
            >
              <option value="">全部书籍</option>
              {books.map((book) => (
                <option key={book.id} value={book.id}>
                  《{book.title}》
                </option>
              ))}
            </select>

            <fieldset
              className="flex flex-wrap items-center gap-1.5"
              aria-label="划线颜色筛选"
            >
              <button
                type="button"
                aria-pressed={selectedColor === ""}
                onClick={() => setSelectedColor("")}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  selectedColor === ""
                    ? "bg-ink-dark text-white"
                    : "bg-xuan-paper text-ink-dark/65 hover:bg-ink-dark/10"
                }`}
              >
                全部
              </button>
              {HIGHLIGHT_COLORS.map((item) => {
                const isActive = selectedColor === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={isActive}
                    aria-label={item.label}
                    onClick={() => setSelectedColor(item.value)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs transition ${
                      isActive
                        ? `${item.softBgClass} ${item.textClass} font-medium ring-2 ${item.ringClass}`
                        : "bg-xuan-paper text-ink-dark/65 hover:bg-ink-dark/5"
                    }`}
                  >
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${item.dotClass}`}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </fieldset>
          </div>

          <div className="relative w-full lg:w-72">
            <svg
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-dark/35"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden="true"
            >
              <circle cx="9" cy="9" r="5.5" />
              <path d="M13.5 13.5L17 17" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              aria-label="搜索原文或笔记"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索原文或笔记…"
              className="w-full rounded-xl border border-ink-dark/15 bg-xuan-paper/60 py-2 pl-9 pr-3 text-sm text-ink-dark placeholder:text-ink-dark/35 outline-none transition focus:border-warm-red/50 focus:ring-2 focus:ring-warm-red/10"
            />
          </div>
        </section>

        {/* Action error feedback */}
        {actionError && (
          <div
            role="alert"
            className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-warm-red/30 bg-warm-red/5 px-4 py-3 text-sm text-warm-red"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="text-xs text-warm-red/70 hover:text-warm-red"
            >
              关闭
            </button>
          </div>
        )}

        {/* Loading state */}
        {highlightsQuery.isLoading && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <span className="h-6 w-6 animate-spin rounded-full border-2 border-warm-red/25 border-t-warm-red" />
            <p className="mt-3 text-sm text-ink-dark/45">正在翻阅你的笔记…</p>
          </div>
        )}

        {/* Error state */}
        {highlightsQuery.isError && (
          <div
            role="alert"
            className="flex flex-col items-center justify-center rounded-2xl border border-warm-red/20 bg-white/80 px-6 py-16 text-center"
          >
            <p className="text-sm text-warm-red">
              {highlightsQuery.error instanceof ApiError
                ? highlightsQuery.error.detail
                : "加载划线与笔记失败，请稍后重试"}
            </p>
            <button
              type="button"
              onClick={() => {
                void highlightsQuery.refetch();
              }}
              className="mt-4 rounded-lg border border-warm-red/30 px-4 py-1.5 text-sm text-warm-red transition hover:bg-warm-red hover:text-white"
            >
              重试
            </button>
          </div>
        )}

        {/* Empty state */}
        {!highlightsQuery.isLoading &&
          !highlightsQuery.isError &&
          highlights.length === 0 && (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink-dark/15 bg-white/60 px-6 py-20 text-center">
              <div
                className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-warm-red/10 font-serif text-2xl text-warm-red"
                aria-hidden="true"
              >
                笺
              </div>
              {hasFilters ? (
                <>
                  <p className="font-serif text-base text-ink-dark/80">
                    没有找到符合条件的划线或笔记
                  </p>
                  <p className="mt-1.5 text-sm text-ink-dark/45">
                    试试调整筛选条件，或更换关键词重新检索
                  </p>
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="mt-6 rounded-lg border border-ink-dark/20 bg-white px-5 py-2 text-sm text-ink-dark transition hover:border-warm-red/40 hover:text-warm-red"
                  >
                    清除筛选
                  </button>
                </>
              ) : (
                <>
                  <p className="font-serif text-base text-ink-dark/80">
                    尚无划线与笔记
                  </p>
                  <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-ink-dark/50">
                    在阅读时选中触动你的文字，即可划线摘录并写下批注，灵感与思考都会归档在这里。
                  </p>
                  <Link
                    to="/"
                    className="mt-6 rounded-lg bg-warm-red px-5 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-warm-red/90"
                  >
                    前往书架阅读
                  </Link>
                </>
              )}
            </div>
          )}

        {/* Highlight cards */}
        {!highlightsQuery.isLoading &&
          !highlightsQuery.isError &&
          highlights.length > 0 && (
            <div className="space-y-4">
              {highlights.map((highlight) => {
                const colorMeta = getColorMeta(highlight.color);
                const isEditing = editingId === highlight.id;
                const isDeleting =
                  deleteMutation.isPending &&
                  deleteMutation.variables === highlight.id;
                const isSaving =
                  updateNoteMutation.isPending &&
                  updateNoteMutation.variables?.id === highlight.id;

                return (
                  <article
                    key={highlight.id}
                    data-color={highlight.color}
                    className="relative flex overflow-hidden rounded-2xl border border-ink-dark/10 bg-white/95 shadow-sm transition hover:shadow-md"
                  >
                    {/* Left accent bar */}
                    <div
                      className={`w-1.5 shrink-0 ${colorMeta.barClass}`}
                      aria-hidden="true"
                    />

                    <div className="flex min-w-0 flex-1 flex-col gap-3 p-5">
                      {/* Meta header */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-dark/55">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-serif text-sm font-semibold text-ink-dark">
                            《{highlight.book_title}》
                          </span>
                          {highlight.chapter_title && (
                            <span className="rounded-md bg-xuan-paper px-2 py-0.5 text-ink-dark/65">
                              {highlight.chapter_title}
                            </span>
                          )}
                          <span className="text-ink-dark/45">
                            第 {highlight.page_index + 1} 页
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${colorMeta.softBgClass} ${colorMeta.textClass}`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${colorMeta.dotClass}`}
                              aria-hidden="true"
                            />
                            {colorMeta.label}
                          </span>
                          <time
                            dateTime={
                              highlight.updated_at || highlight.created_at
                            }
                            className="text-ink-dark/40"
                          >
                            {formatDate(
                              highlight.updated_at || highlight.created_at,
                            )}
                          </time>
                        </div>
                      </div>

                      {/* Quote block */}
                      <blockquote className="font-serif text-[15px] leading-relaxed text-ink-dark/90">
                        “{highlight.selected_text}”
                      </blockquote>

                      {/* Note body / inline editor */}
                      {isEditing ? (
                        <div className="rounded-xl border border-warm-red/25 bg-xuan-paper/70 p-3">
                          <textarea
                            aria-label="编辑笔记内容"
                            value={editingNote}
                            onChange={(e) => setEditingNote(e.target.value)}
                            placeholder="写下此刻的感悟与批注…"
                            rows={3}
                            className="w-full resize-y rounded-lg border border-ink-dark/15 bg-white px-3 py-2 text-sm leading-relaxed text-ink-dark outline-none focus:border-warm-red/50 focus:ring-2 focus:ring-warm-red/10"
                          />
                          <div className="mt-2.5 flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={cancelEditing}
                              disabled={isSaving}
                              className="rounded-lg border border-ink-dark/15 bg-white px-3 py-1.5 text-xs text-ink-dark/70 transition hover:bg-xuan-paper disabled:opacity-50"
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveNote(highlight.id)}
                              disabled={isSaving}
                              className="rounded-lg bg-warm-red px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-warm-red/90 disabled:opacity-50"
                            >
                              {isSaving ? "保存中…" : "保存"}
                            </button>
                          </div>
                        </div>
                      ) : highlight.note ? (
                        <div className="rounded-xl border border-ink-dark/5 bg-xuan-paper/75 px-4 py-3 text-sm leading-relaxed text-ink-dark/80 whitespace-pre-wrap">
                          <span className="mr-2 text-xs font-medium text-warm-red/80">
                            笔记
                          </span>
                          {highlight.note}
                        </div>
                      ) : null}

                      {/* Actions footer */}
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-dark/5 pt-3">
                        <div className="flex items-center gap-3">
                          {!isEditing && (
                            <button
                              type="button"
                              onClick={() => startEditing(highlight)}
                              className="text-xs font-medium text-ink-dark/60 transition hover:text-warm-red"
                            >
                              {highlight.note ? "编辑笔记" : "添加笔记"}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => deleteMutation.mutate(highlight.id)}
                            className="text-xs text-ink-dark/45 transition hover:text-warm-red disabled:opacity-50"
                          >
                            {isDeleting ? "删除中…" : "删除"}
                          </button>
                        </div>

                        <Link
                          to={`/reader/${highlight.book_id}?page=${highlight.page_index}`}
                          className="text-xs font-medium text-warm-red transition hover:text-warm-red/80 hover:underline"
                        >
                          跳转阅读 →
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
      </main>
    </div>
  );
}
