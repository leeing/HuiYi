import type { Bookmark, Highlight } from "@/api/types";
import { THEME_STYLES } from "@/lib/readerPrefs";
import type { ReaderTheme } from "@/lib/readerPrefs";
import { useMemo, useState } from "react";

const HIGHLIGHT_ACCENT: Record<string, string> = {
  amber: "#D9A441",
  sage: "#689170",
  rose: "#C46B6B",
  indigo: "#5C74A1",
};

function formatDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("zh-CN", {
    month: "numeric",
    day: "numeric",
  });
}

export interface NotesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  highlights: Highlight[];
  bookmarks: Bookmark[];
  theme?: ReaderTheme;
  onJumpToPage: (pageIndex: number) => void;
  onDeleteHighlight: (id: string) => void;
  onEditHighlight?: (highlight: Highlight) => void;
  onDeleteBookmark: (id: string) => void;
}

type DrawerTab = "highlights" | "bookmarks";

export default function NotesDrawer({
  isOpen,
  onClose,
  highlights,
  bookmarks,
  theme = "light",
  onJumpToPage,
  onDeleteHighlight,
  onEditHighlight,
  onDeleteBookmark,
}: NotesDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>("highlights");
  const palette = THEME_STYLES[theme];

  const sortedHighlights = useMemo(
    () =>
      [...highlights].sort((a, b) =>
        a.page_index !== b.page_index
          ? a.page_index - b.page_index
          : a.start_offset - b.start_offset,
      ),
    [highlights],
  );

  const sortedBookmarks = useMemo(
    () => [...bookmarks].sort((a, b) => a.page_index - b.page_index),
    [bookmarks],
  );

  if (!isOpen) return null;

  return (
    <aside
      aria-label="笔记与书签"
      data-theme={theme}
      className="fixed inset-y-0 right-0 z-40 flex w-80 max-w-[90vw] flex-col border-l shadow-2xl transition-colors"
      style={{
        backgroundColor: palette.pageBg,
        borderColor: palette.border,
        color: palette.text,
      }}
    >
      <div
        className="flex items-center justify-between border-b px-4 py-3"
        style={{ borderColor: palette.border }}
      >
        <h2 className="text-sm font-semibold" style={{ color: palette.text }}>
          笔记与书签
        </h2>
        <button
          type="button"
          aria-label="关闭笔记栏"
          onClick={onClose}
          className="rounded-md px-1.5 py-0.5 text-sm transition hover:opacity-80"
          style={{ color: palette.mutedText }}
        >
          ✕
        </button>
      </div>

      <div
        role="tablist"
        aria-label="笔记分类"
        className="grid grid-cols-2 border-b"
        style={{ borderColor: palette.border }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "highlights"}
          onClick={() => setActiveTab("highlights")}
          className="border-b-2 px-3 py-2.5 text-xs font-medium transition"
          style={{
            borderBottomColor:
              activeTab === "highlights" ? palette.accent : "transparent",
            color:
              activeTab === "highlights" ? palette.accent : palette.mutedText,
            backgroundColor:
              activeTab === "highlights" ? palette.surfaceBg : "transparent",
          }}
        >
          划线笔记 ({sortedHighlights.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "bookmarks"}
          onClick={() => setActiveTab("bookmarks")}
          className="border-b-2 px-3 py-2.5 text-xs font-medium transition"
          style={{
            borderBottomColor:
              activeTab === "bookmarks" ? palette.accent : "transparent",
            color:
              activeTab === "bookmarks" ? palette.accent : palette.mutedText,
            backgroundColor:
              activeTab === "bookmarks" ? palette.surfaceBg : "transparent",
          }}
        >
          书签 ({sortedBookmarks.length})
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {activeTab === "highlights" ? (
          sortedHighlights.length === 0 ? (
            <p
              className="px-2 py-8 text-center text-xs leading-relaxed"
              style={{ color: palette.mutedText }}
            >
              还没有划线笔记
              <br />
              选中正文文字即可高亮或写下批注
            </p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {sortedHighlights.map((item) => {
                const accent = HIGHLIGHT_ACCENT[item.color] ?? "#D9A441";
                return (
                  <li
                    key={item.id}
                    className="rounded-xl border border-l-4 p-3 transition"
                    style={{
                      backgroundColor: palette.surfaceBg,
                      borderColor: palette.border,
                      borderLeftColor: accent,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => onJumpToPage(item.page_index)}
                      className="w-full text-left transition hover:opacity-85"
                    >
                      <p
                        className="line-clamp-3 text-xs leading-relaxed"
                        style={{ color: palette.text }}
                      >
                        {item.selected_text}
                      </p>
                      {item.note && (
                        <p
                          className="mt-1.5 rounded-md px-2 py-1 text-xs leading-relaxed"
                          style={{
                            backgroundColor: palette.pageBg,
                            color: palette.text,
                          }}
                        >
                          {item.note}
                        </p>
                      )}
                    </button>

                    <div
                      className="mt-2 flex items-center justify-between gap-2 text-[11px]"
                      style={{ color: palette.mutedText }}
                    >
                      <span className="truncate">
                        第 {item.page_index + 1} 页
                        {item.chapter_title ? ` · ${item.chapter_title}` : ""}
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        {onEditHighlight && (
                          <button
                            type="button"
                            aria-label="编辑划线"
                            onClick={() => onEditHighlight(item)}
                            className="transition hover:opacity-80"
                            style={{ color: palette.accent }}
                          >
                            编辑
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label="删除划线"
                          onClick={() => onDeleteHighlight(item.id)}
                          className="transition hover:opacity-80"
                          style={{ color: "#B44747" }}
                        >
                          删除
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )
        ) : sortedBookmarks.length === 0 ? (
          <p
            className="px-2 py-8 text-center text-xs leading-relaxed"
            style={{ color: palette.mutedText }}
          >
            还没有书签
            <br />
            点击顶部「书签」记录当前阅读位置
          </p>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {sortedBookmarks.map((bm) => (
              <li
                key={bm.id}
                className="rounded-xl border p-3 transition"
                style={{
                  backgroundColor: palette.surfaceBg,
                  borderColor: palette.border,
                }}
              >
                <button
                  type="button"
                  onClick={() => onJumpToPage(bm.page_index)}
                  className="w-full text-left transition hover:opacity-85"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-xs font-medium"
                      style={{ color: palette.accent }}
                    >
                      第 {bm.page_index + 1} 页
                    </span>
                    <span
                      className="text-[11px]"
                      style={{ color: palette.mutedText }}
                    >
                      {formatDate(bm.created_at)}
                    </span>
                  </div>
                  {bm.chapter_title && (
                    <p
                      className="mt-1 truncate text-xs font-medium"
                      style={{ color: palette.text }}
                    >
                      {bm.chapter_title}
                    </p>
                  )}
                  {bm.excerpt && (
                    <p
                      className="mt-1 line-clamp-2 text-xs leading-relaxed"
                      style={{ color: palette.mutedText }}
                    >
                      {bm.excerpt}
                    </p>
                  )}
                </button>
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    aria-label="删除书签"
                    onClick={() => onDeleteBookmark(bm.id)}
                    className="text-[11px] transition hover:opacity-80"
                    style={{ color: "#B44747" }}
                  >
                    删除
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
