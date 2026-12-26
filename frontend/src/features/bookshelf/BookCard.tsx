import { ApiError } from "@/api/client";
import {
  useDeleteBook,
  useDownloadBook,
  useUpdateBook,
} from "@/api/hooks/useBooks";
import type { Book } from "@/api/types";
import { bookGradient } from "@/lib/bookGradient";
import type { FormEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

interface BookCardProps {
  book: Book;
  userId: string;
}

const FILE_TYPE_LABELS: Record<string, string> = {
  txt: "TXT",
  pdf: "PDF",
  epub: "EPUB",
  mobi: "MOBI",
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getReadingStatus(progress: number): {
  label: string;
  className: string;
} {
  if (progress >= 100) {
    return {
      label: "已读完",
      className: "bg-emerald-700/10 text-emerald-800",
    };
  }
  if (progress > 0) {
    return {
      label: "阅读中",
      className: "bg-warm-red/10 text-warm-red",
    };
  }
  return {
    label: "未开始",
    className: "bg-ink-dark/5 text-ink-dark/55",
  };
}

export default function BookCard({ book, userId }: BookCardProps) {
  const gradient = bookGradient(book.title);
  const clampedProgress = Math.max(0, Math.min(100, Math.round(book.progress)));
  const status = getReadingStatus(clampedProgress);

  const [menuOpen, setMenuOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editTitle, setEditTitle] = useState(book.title);
  const [editAuthor, setEditAuthor] = useState(book.author);
  const [editError, setEditError] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  const updateMutation = useUpdateBook(userId);
  const deleteMutation = useDeleteBook(userId);
  const downloadBook = useDownloadBook();

  useEffect(() => {
    if (!menuOpen) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  function handleMenuClick(action: "download" | "rename" | "delete") {
    setMenuOpen(false);
    if (action === "download") {
      downloadBook(book.id);
    } else if (action === "rename") {
      setEditTitle(book.title);
      setEditAuthor(book.author);
      setEditError(null);
      setEditMode(true);
    } else if (action === "delete") {
      if (window.confirm(`确定要删除《${book.title}》吗？`)) {
        void deleteMutation.mutateAsync(book.id);
      }
    }
  }

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedTitle = editTitle.trim();
    if (!trimmedTitle) {
      setEditError("书名不能为空");
      return;
    }
    setEditError(null);
    try {
      await updateMutation.mutateAsync({
        bookId: book.id,
        payload: { title: trimmedTitle, author: editAuthor.trim() },
      });
      setEditMode(false);
    } catch (err) {
      if (err instanceof ApiError) {
        setEditError(err.detail);
      } else {
        setEditError("保存失败，请重试");
      }
    }
  }

  if (editMode) {
    return (
      <form
        onSubmit={handleSaveEdit}
        onKeyDown={(e) => {
          if (e.key === "Escape") setEditMode(false);
        }}
        className="flex h-full flex-col overflow-hidden rounded-xl border border-warm-red/30 bg-white p-3 shadow-sm"
      >
        <p className="mb-2 text-xs font-medium text-ink-dark/60">
          编辑书籍信息
        </p>
        <label className="sr-only" htmlFor={`edit-title-${book.id}`}>
          书名
        </label>
        <input
          id={`edit-title-${book.id}`}
          type="text"
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
          className="mb-2 rounded-lg border border-ink-dark/15 bg-xuan-paper/50 px-2.5 py-1.5 text-sm font-medium text-ink-dark focus:border-warm-red/50 focus:outline-none"
          placeholder="书名"
        />
        <label className="sr-only" htmlFor={`edit-author-${book.id}`}>
          作者
        </label>
        <input
          id={`edit-author-${book.id}`}
          type="text"
          value={editAuthor}
          onChange={(e) => setEditAuthor(e.target.value)}
          className="mb-2 rounded-lg border border-ink-dark/15 bg-xuan-paper/50 px-2.5 py-1.5 text-xs text-ink-dark/80 focus:border-warm-red/50 focus:outline-none"
          placeholder="作者"
        />
        {editError && (
          <p role="alert" className="mb-2 text-xs text-warm-red">
            {editError}
          </p>
        )}
        <div className="mt-auto flex gap-2 pt-2">
          <button
            type="button"
            onClick={() => setEditMode(false)}
            className="flex-1 rounded-lg border border-ink-dark/15 px-3 py-1.5 text-xs text-ink-dark/70 transition hover:bg-xuan-paper"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={updateMutation.isPending}
            className="flex-1 rounded-lg bg-warm-red px-3 py-1.5 text-xs text-white transition hover:bg-warm-red/90 disabled:opacity-50"
          >
            {updateMutation.isPending ? "保存中…" : "保存"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-xl border border-ink-dark/10 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-warm-red/25 hover:shadow-md">
      <Link
        to={`/reader/${book.id}`}
        className="flex h-full flex-col focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-warm-red/60"
        aria-label={`阅读《${book.title}》`}
      >
        {/* Cover */}
        <div
          className="relative h-40 w-full overflow-hidden"
          style={{ background: gradient }}
          aria-hidden="true"
        >
          {/* Subtle spine & thread-bound inner frame */}
          <div className="absolute inset-y-0 left-0 w-2.5 bg-black/15" />
          <div className="absolute inset-y-0 left-2.5 w-px bg-white/25" />
          <div className="absolute inset-3 rounded-sm border border-white/25" />
          <div className="absolute bottom-3 right-3 h-5 w-5 rotate-45 rounded-[2px] border border-white/30 bg-white/10" />
        </div>

        {/* Info */}
        <div className="flex flex-1 flex-col gap-1.5 bg-white p-3">
          <p className="line-clamp-2 min-h-[2.5rem] text-sm font-medium leading-snug text-ink-dark">
            {book.title}
          </p>
          <p className="truncate text-xs text-ink-dark/55">
            {book.author || "佚名"}
          </p>

          <div className="mt-auto space-y-2 pt-2">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-dark/10">
              <div
                className={`h-full rounded-full transition-all ${
                  clampedProgress >= 100
                    ? "bg-emerald-600/80"
                    : "bg-warm-red/75"
                }`}
                style={{ width: `${clampedProgress}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${status.className}`}
              >
                {status.label}
              </span>
              <div className="flex items-center gap-1.5 text-[11px] text-ink-dark/45">
                <span>{clampedProgress}%</span>
                {book.file_size != null && book.file_size > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formatFileSize(book.file_size)}</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </Link>

      {/* File type badge */}
      {book.file_type && (
        <div className="pointer-events-none absolute right-2 top-2">
          <span className="rounded bg-ink-dark/65 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-white backdrop-blur-sm">
            {FILE_TYPE_LABELS[book.file_type.toLowerCase()] ??
              book.file_type.toUpperCase()}
          </span>
        </div>
      )}

      {/* Action menu (visible on hover, keyboard focus-within, or when open) */}
      <div
        ref={menuContainerRef}
        className={`absolute left-2 top-2 transition-opacity ${
          menuOpen
            ? "opacity-100"
            : "opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-within:opacity-100"
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setMenuOpen((open) => !open);
          }}
          className="rounded-md bg-white/90 p-1 text-ink-dark shadow-sm backdrop-blur-sm transition hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-warm-red/60"
          aria-label="更多操作"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          <svg
            className="h-4 w-4 text-ink-dark"
            fill="currentColor"
            viewBox="0 0 24 24"
            role="img"
            aria-label="菜单"
          >
            <circle cx="12" cy="5" r="2" />
            <circle cx="12" cy="12" r="2" />
            <circle cx="12" cy="19" r="2" />
          </svg>
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute left-0 top-full z-10 mt-1 w-28 overflow-hidden rounded-lg border border-ink-dark/10 bg-white py-1 shadow-lg"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => handleMenuClick("download")}
              className="w-full px-3 py-1.5 text-left text-xs text-ink-dark transition hover:bg-xuan-paper focus:bg-xuan-paper focus:outline-none"
            >
              下载
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleMenuClick("rename")}
              className="w-full px-3 py-1.5 text-left text-xs text-ink-dark transition hover:bg-xuan-paper focus:bg-xuan-paper focus:outline-none"
            >
              重命名
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleMenuClick("delete")}
              className="w-full px-3 py-1.5 text-left text-xs text-warm-red transition hover:bg-warm-red/10 focus:bg-warm-red/10 focus:outline-none"
            >
              删除
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
