import { ApiError } from "@/api/client";
import {
  useAddPublicBook,
  usePublicLibrary,
} from "@/api/hooks/usePublicLibrary";
import type { PublicBookItem } from "@/api/types";
import { useAuth } from "@/app/AuthContext";
import { bookGradient } from "@/lib/bookGradient";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

function formatWordCount(count: number): string {
  if (count <= 0) return "";
  if (count >= 10000) {
    return `约 ${(count / 10000).toFixed(1).replace(/\.0$/, "")} 万字`;
  }
  if (count >= 1000) {
    return `约 ${(count / 1000).toFixed(1).replace(/\.0$/, "")} 千字`;
  }
  return `约 ${count} 字`;
}

export default function PublicLibraryPage() {
  const auth = useAuth();
  const userId = auth.status === "authenticated" ? auth.userId : "";

  const [selectedCategory, setSelectedCategory] = useState("全部");
  const [searchQuery, setSearchQuery] = useState("");
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const { data, isLoading, isError, refetch } = usePublicLibrary(
    userId,
    selectedCategory,
    searchQuery,
  );
  const addMutation = useAddPublicBook(userId);

  const categories = useMemo(() => {
    const apiCategories = data?.categories ?? [];
    return ["全部", ...apiCategories.filter((c) => c !== "全部")];
  }, [data?.categories]);

  const books = data?.books ?? [];
  const hasFilter =
    selectedCategory !== "全部" || searchQuery.trim().length > 0;

  async function handleAddBook(book: PublicBookItem) {
    setNotice(null);
    try {
      const res = await addMutation.mutateAsync(book.slug);
      setNotice({
        type: "success",
        text: res.already_existed
          ? `《${book.title}》已在书架中`
          : `《${book.title}》已加入书架`,
      });
    } catch (err) {
      setNotice({
        type: "error",
        text:
          err instanceof ApiError
            ? err.detail
            : `加入《${book.title}》失败，请重试`,
      });
    }
  }

  function resetFilters() {
    setSelectedCategory("全部");
    setSearchQuery("");
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Header */}
      <header className="mb-7 rounded-2xl border border-ink-dark/10 bg-gradient-to-br from-white via-xuan-paper to-warm-red/5 p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-[0.2em] text-warm-red">
              公版典籍 · 共享书房
            </p>
            <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-ink-dark">
              公版经典书库
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-dark/65">
              精选传世公版名著，共享源文件实现零重复存储，点击即可瞬时加入你的个人书架开始阅读。
            </p>
          </div>
          <Link
            to="/"
            className="shrink-0 rounded-lg border border-ink-dark/15 bg-white px-3.5 py-2 text-sm text-ink-dark/75 transition hover:border-warm-red/35 hover:text-warm-red"
          >
            ← 返回书架
          </Link>
        </div>
      </header>

      {/* Filter Toolbar */}
      <div className="mb-6 flex flex-col gap-3 rounded-xl border border-ink-dark/10 bg-white/80 p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="书籍分类"
        >
          {categories.map((category) => {
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(category)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? "bg-warm-red text-white shadow-sm"
                    : "bg-xuan-paper text-ink-dark/70 hover:bg-ink-dark/10"
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索书名、作者或简介…"
            aria-label="搜索书名、作者或简介"
            className="w-full rounded-lg border border-ink-dark/15 bg-xuan-paper/50 py-1.5 pl-3 pr-8 text-sm text-ink-dark placeholder:text-ink-dark/35 focus:border-warm-red/50 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="清除搜索"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-ink-dark/40 hover:text-ink-dark"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {notice && (
        <div
          role={notice.type === "error" ? "alert" : "status"}
          className={`mb-5 flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm ${
            notice.type === "error"
              ? "border-warm-red/25 bg-warm-red/10 text-warm-red"
              : "border-emerald-700/20 bg-emerald-50 text-emerald-800"
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="关闭提示"
            className="ml-3 text-xs opacity-65 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      {/* Loading State */}
      {isLoading && (
        <output className="block py-16 text-center">
          <span className="text-sm text-ink-dark/45">正在加载公版书库…</span>
        </output>
      )}

      {/* Error State */}
      {isError && (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-warm-red/20 bg-white py-16 text-center">
          <span className="text-sm text-warm-red">
            公版书库加载失败，请稍后重试
          </span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="rounded-lg border border-ink-dark/15 px-4 py-1.5 text-xs text-ink-dark/75 hover:bg-xuan-paper"
          >
            重试
          </button>
        </div>
      )}

      {/* Empty Filter State */}
      {!isLoading && !isError && books.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink-dark/15 bg-white/70 px-6 py-20 text-center">
          <p className="text-3xl" aria-hidden="true">
            📜
          </p>
          <p className="mt-3 text-sm font-medium text-ink-dark/65">
            {hasFilter ? "未找到匹配的公版书籍" : "公版书库暂无书籍"}
          </p>
          {hasFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 rounded-lg border border-ink-dark/15 px-4 py-1.5 text-xs text-ink-dark/75 transition hover:bg-xuan-paper"
            >
              清除筛选
            </button>
          )}
        </div>
      )}

      {/* Catalog Grid */}
      {!isLoading && !isError && books.length > 0 && (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {books.map((book) => {
            const wordLabel = formatWordCount(book.word_count);
            const inShelf =
              book.already_in_shelf && Boolean(book.shelf_book_id);
            const isAdding =
              addMutation.isPending && addMutation.variables === book.slug;

            return (
              <article
                key={book.slug}
                className="flex h-full flex-col overflow-hidden rounded-2xl border border-ink-dark/10 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-warm-red/25 hover:shadow-md"
              >
                <div
                  className="h-2 w-full"
                  style={{ background: bookGradient(book.title) }}
                  aria-hidden="true"
                />

                <div className="flex flex-1 flex-col p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {book.era && (
                        <span className="rounded-full bg-xuan-paper px-2.5 py-0.5 text-[11px] font-medium text-ink-dark/70">
                          {book.era}
                        </span>
                      )}
                      {book.category && (
                        <span className="rounded-full border border-warm-red/20 px-2.5 py-0.5 text-[11px] text-warm-red">
                          {book.category}
                        </span>
                      )}
                    </div>
                    {wordLabel && (
                      <span className="text-[11px] text-ink-dark/45">
                        {wordLabel}
                      </span>
                    )}
                  </div>

                  <h2 className="text-lg font-semibold text-ink-dark">
                    {book.title}
                  </h2>
                  <p className="mt-0.5 text-sm text-ink-dark/55">
                    {book.author}
                  </p>

                  <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-ink-dark/70">
                    {book.description}
                  </p>

                  <div className="mt-auto pt-5">
                    {inShelf && book.shelf_book_id ? (
                      <Link
                        to={`/reader/${book.shelf_book_id}`}
                        className="inline-flex w-full items-center justify-center rounded-xl border border-warm-red/30 bg-warm-red/5 px-4 py-2 text-sm font-medium text-warm-red transition hover:bg-warm-red/10"
                      >
                        已在书架 · 去阅读
                      </Link>
                    ) : (
                      <button
                        type="button"
                        disabled={isAdding}
                        onClick={() => void handleAddBook(book)}
                        className="inline-flex w-full items-center justify-center rounded-xl bg-warm-red px-4 py-2 text-sm font-medium text-white transition hover:bg-warm-red/90 disabled:opacity-60"
                      >
                        {isAdding ? "加入中…" : "一键加入书架"}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
