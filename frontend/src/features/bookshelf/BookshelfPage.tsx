import { useBooks, useCurrentBook } from "@/api/hooks/useBooks";
import { useAuth } from "@/app/AuthContext";
import { bookGradient } from "@/lib/bookGradient";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import BookCard from "./BookCard";
import UploadModal from "./UploadModal";

type StatusFilter = "all" | "reading" | "unread" | "finished";

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "reading", label: "阅读中" },
  { value: "unread", label: "未开始" },
  { value: "finished", label: "已读完" },
];

const FORMAT_OPTIONS = [
  { value: "all", label: "全部格式" },
  { value: "txt", label: "TXT" },
  { value: "pdf", label: "PDF" },
  { value: "epub", label: "EPUB" },
  { value: "mobi", label: "MOBI" },
];

export default function BookshelfPage() {
  const auth = useAuth();
  const userId = auth.status === "authenticated" ? auth.userId : "";

  const { data, isLoading, isError, refetch } = useBooks(userId);
  const { data: currentBookData } = useCurrentBook(userId);

  const [showUpload, setShowUpload] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [formatFilter, setFormatFilter] = useState("all");

  const books = data?.books ?? [];

  const heroBook = useMemo(() => {
    const currentId = currentBookData?.book_id;
    if (!currentId) return null;
    const matched = books.find((b) => b.id === currentId);
    if (matched) {
      return {
        id: matched.id,
        title: matched.title,
        author: matched.author || "佚名",
        progress: Math.max(0, Math.min(100, Math.round(matched.progress))),
        fileType: matched.file_type,
      };
    }
    if (currentBookData.title) {
      return {
        id: currentId,
        title: currentBookData.title,
        author: currentBookData.author || "佚名",
        progress: 0,
        fileType: undefined,
      };
    }
    return null;
  }, [books, currentBookData]);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return books.filter((book) => {
      if (q) {
        const titleMatch = book.title.toLowerCase().includes(q);
        const authorMatch = (book.author ?? "").toLowerCase().includes(q);
        if (!titleMatch && !authorMatch) return false;
      }

      if (statusFilter === "reading") {
        if (!(book.progress > 0 && book.progress < 100)) return false;
      } else if (statusFilter === "unread") {
        if (book.progress > 0) return false;
      } else if (statusFilter === "finished") {
        if (book.progress < 100) return false;
      }

      if (formatFilter !== "all") {
        if ((book.file_type ?? "").toLowerCase() !== formatFilter) return false;
      }

      return true;
    });
  }, [books, searchQuery, statusFilter, formatFilter]);

  const hasActiveFilter =
    searchQuery.trim().length > 0 ||
    statusFilter !== "all" ||
    formatFilter !== "all";

  function resetFilters() {
    setSearchQuery("");
    setStatusFilter("all");
    setFormatFilter("all");
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Continue Reading Hero Card */}
      {!isLoading && !isError && heroBook && (
        <section
          aria-label="继续阅读"
          className="mb-8 overflow-hidden rounded-2xl border border-ink-dark/10 bg-white shadow-sm"
        >
          <div className="flex flex-col gap-5 bg-gradient-to-br from-xuan-paper via-white to-warm-red/5 p-5 sm:flex-row sm:items-center sm:p-6">
            <div
              className="relative h-28 w-20 shrink-0 overflow-hidden rounded-lg shadow-md sm:h-32 sm:w-24"
              style={{ background: bookGradient(heroBook.title) }}
              aria-hidden="true"
            >
              <div className="absolute inset-y-0 left-0 w-2 bg-black/15" />
              <div className="absolute inset-2 rounded-[2px] border border-white/30" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="mb-1.5 flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-warm-red/10 px-2.5 py-0.5 text-xs font-medium text-warm-red">
                  <span className="h-1.5 w-1.5 rounded-full bg-warm-red" />
                  继续阅读
                </span>
                {heroBook.fileType && (
                  <span className="rounded bg-ink-dark/5 px-1.5 py-0.5 text-[10px] font-medium uppercase text-ink-dark/55">
                    {heroBook.fileType}
                  </span>
                )}
              </div>

              <h2 className="truncate text-xl font-semibold text-ink-dark">
                {heroBook.title}
              </h2>
              <p className="mt-0.5 text-sm text-ink-dark/60">
                {heroBook.author}
              </p>

              <div className="mt-4 flex max-w-md items-center gap-3">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink-dark/10">
                  <div
                    className={`h-full rounded-full transition-all ${
                      heroBook.progress >= 100
                        ? "bg-emerald-600/80"
                        : "bg-warm-red"
                    }`}
                    style={{ width: `${heroBook.progress}%` }}
                  />
                </div>
                <span className="shrink-0 text-xs font-medium text-ink-dark/60">
                  已读 {heroBook.progress}%
                </span>
              </div>
            </div>

            <div className="shrink-0">
              <Link
                to={`/reader/${heroBook.id}`}
                className="inline-flex items-center justify-center rounded-xl bg-warm-red px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-warm-red/90"
              >
                继续阅读 →
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Toolbar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-xl font-semibold text-ink-dark">我的书籍</h1>
          {!isLoading && !isError && (
            <span className="text-xs text-ink-dark/45">
              {hasActiveFilter
                ? `${filteredBooks.length} / ${books.length} 本`
                : `共 ${books.length} 本`}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            to="/library"
            className="rounded-lg border border-ink-dark/15 bg-white px-3.5 py-2 text-sm text-ink-dark/75 transition hover:border-warm-red/35 hover:text-warm-red"
          >
            逛逛公版书库 →
          </Link>
          <button
            type="button"
            onClick={() => setShowUpload(true)}
            className="rounded-lg bg-warm-red px-4 py-2 text-sm font-medium text-white transition hover:bg-warm-red/90"
          >
            + 上传
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      {!isLoading && !isError && books.length > 0 && (
        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-ink-dark/10 bg-white/80 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-xs">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索书名或作者…"
              aria-label="搜索书名或作者"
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

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {STATUS_OPTIONS.map((option) => {
                const active = statusFilter === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStatusFilter(option.value)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      active
                        ? "bg-warm-red text-white shadow-sm"
                        : "bg-xuan-paper text-ink-dark/65 hover:bg-ink-dark/10"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            <select
              aria-label="按格式筛选"
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value)}
              className="rounded-lg border border-ink-dark/15 bg-white px-2.5 py-1 text-xs text-ink-dark/75 focus:border-warm-red/50 focus:outline-none"
            >
              {FORMAT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Loading */}
      {isLoading && (
        <output className="block py-16 text-center">
          <span className="text-sm text-ink-dark/45">加载中…</span>
        </output>
      )}

      {/* Error */}
      {isError && (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-warm-red/20 bg-white py-16 text-center">
          <span className="text-sm text-warm-red">加载失败，请刷新重试</span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="rounded-lg border border-ink-dark/15 px-4 py-1.5 text-xs text-ink-dark/75 hover:bg-xuan-paper"
          >
            重试
          </button>
        </div>
      )}

      {/* Empty Shelf */}
      {!isLoading && !isError && data && books.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink-dark/15 bg-white/70 px-6 py-20 text-center">
          <p className="text-4xl" aria-hidden="true">
            📚
          </p>
          <p className="mt-4 text-base font-medium text-ink-dark/70">
            书架还是空的
          </p>
          <p className="mt-1 text-sm text-ink-dark/45">
            上传你的第一本书，或前往公版经典书库一键添书
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setShowUpload(true)}
              className="rounded-lg bg-warm-red px-5 py-2 text-sm font-medium text-white transition hover:bg-warm-red/90"
            >
              上传书籍
            </button>
            <Link
              to="/library"
              className="rounded-lg border border-warm-red/30 bg-white px-5 py-2 text-sm font-medium text-warm-red transition hover:bg-warm-red/5"
            >
              逛逛公版书库 →
            </Link>
          </div>
        </div>
      )}

      {/* Empty Filter Result */}
      {!isLoading &&
        !isError &&
        data &&
        books.length > 0 &&
        filteredBooks.length === 0 && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-ink-dark/10 bg-white/70 py-16 text-center">
            <p className="text-sm text-ink-dark/60">没有找到符合条件的书籍</p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 rounded-lg border border-ink-dark/15 px-4 py-1.5 text-xs text-ink-dark/75 transition hover:bg-xuan-paper"
            >
              重置筛选
            </button>
          </div>
        )}

      {/* Book Grid */}
      {!isLoading && !isError && data && filteredBooks.length > 0 && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filteredBooks.map((book) => (
            <BookCard key={book.id} book={book} userId={userId} />
          ))}
        </div>
      )}

      {/* Upload Modal */}
      {showUpload && (
        <UploadModal userId={userId} onClose={() => setShowUpload(false)} />
      )}
    </div>
  );
}
