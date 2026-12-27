import {
  useBookmarks,
  useDeleteBookmark,
  useToggleBookmark,
} from "@/api/hooks/useBookmarks";
import {
  useCreateHighlight,
  useDeleteHighlight,
  useHighlights,
  useUpdateHighlight,
} from "@/api/hooks/useHighlights";
import {
  useBookContent,
  useRecordReadingActivity,
  useUpdateCurrentBook,
} from "@/api/hooks/useReader";
import type { Highlight, HighlightColor } from "@/api/types";
import { AuthContext } from "@/app/AuthContext";
import { paginateWithOffsets } from "@/lib/paginate";
import { THEME_STYLES } from "@/lib/readerPrefs";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import AiOverlay from "./AiOverlay";
import HighlightPopover from "./HighlightPopover";
import NotesDrawer from "./NotesDrawer";
import ReaderContent from "./ReaderContent";
import ReaderPrefsPanel from "./ReaderPrefsPanel";
import SelectionMenu from "./SelectionMenu";
import TocSidebar from "./TocSidebar";
import { useReaderPrefs } from "./useReaderPrefs";

const CHARS_PER_PAGE = 800;
const ACTIVITY_INTERVAL_MS = 30_000;
const ACTIVITY_MIN_SECONDS = 5;

const HIGHLIGHT_COLORS = new Set<string>(["amber", "sage", "rose", "indigo"]);

function normalizeHighlightColor(color: string): HighlightColor {
  return HIGHLIGHT_COLORS.has(color) ? (color as HighlightColor) : "amber";
}

interface SelectionState {
  text: string;
  x: number;
  y: number;
}

type PopoverState =
  | { mode: "create"; text: string }
  | { mode: "edit"; highlight: Highlight };

export default function ReaderPage() {
  const { bookId } = useParams<{ bookId: string }>();
  const bookIdStr = bookId ?? "";
  const [searchParams] = useSearchParams();

  const authCtx = useContext(AuthContext);
  const userId = authCtx?.status === "authenticated" ? authCtx.userId : "";

  const { data, isLoading, isError } = useBookContent(bookIdStr);
  const { mutate: updateCurrentBook } = useUpdateCurrentBook();
  const { mutate: recordActivity } = useRecordReadingActivity();

  const { data: highlightsData } = useHighlights(userId, bookIdStr);
  const { mutate: createHighlight, isPending: isCreatingHighlight } =
    useCreateHighlight(userId);
  const { mutate: updateHighlight, isPending: isUpdatingHighlight } =
    useUpdateHighlight(userId);
  const { mutate: deleteHighlight } = useDeleteHighlight(userId);

  const { data: bookmarksData } = useBookmarks(userId, bookIdStr);
  const { mutate: toggleBookmark } = useToggleBookmark(userId, bookIdStr);
  const { mutate: deleteBookmark } = useDeleteBookmark(userId, bookIdStr);

  const [currentPage, setCurrentPage] = useState(0);
  const [hydratedBookId, setHydratedBookId] = useState<string | null>(null);
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [popoverState, setPopoverState] = useState<PopoverState | null>(null);
  const [aiState, setAiState] = useState<{ selectedText: string } | null>(null);
  const [showPrefs, setShowPrefs] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showMobileToc, setShowMobileToc] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const recordActivityRef = useRef(recordActivity);
  recordActivityRef.current = recordActivity;

  const { prefs, setPrefs } = useReaderPrefs();
  const palette = THEME_STYLES[prefs.theme];

  const content = data?.content ?? "";
  const slices = useMemo(
    () => paginateWithOffsets(content, CHARS_PER_PAGE),
    [content],
  );
  const totalPages = slices.length;
  const currentSlice = slices[currentPage];
  const currentExcerpt = (currentSlice?.text ?? "").slice(0, 80).trim();

  const bookHighlights = highlightsData?.highlights ?? [];
  const bookmarks = bookmarksData?.bookmarks ?? [];

  const currentBookmark = useMemo(
    () => bookmarks.find((bm) => bm.page_index === currentPage) ?? null,
    [bookmarks, currentPage],
  );

  const currentChapterTitle = useMemo(() => {
    const toc = data?.toc;
    if (!toc || toc.length === 0) return "";
    const pageStart = currentSlice?.startOffset ?? 0;
    let activeTitle = "";
    for (const item of toc) {
      if (item.char_offset <= pageStart) {
        activeTitle = item.title;
      } else {
        break;
      }
    }
    return activeTitle;
  }, [data?.toc, currentSlice?.startOffset]);

  const searchMatchPages = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!showSearch || !query) return [];
    const matches: number[] = [];
    for (let i = 0; i < slices.length; i++) {
      const slice = slices[i];
      if (slice?.text.toLowerCase().includes(query)) {
        matches.push(i);
      }
    }
    return matches;
  }, [searchQuery, showSearch, slices]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Restore initial currentPage ONCE per loaded book before any progress write.
  useEffect(() => {
    if (!data || !bookIdStr || hydratedBookId === bookIdStr) return;
    const maxPage = Math.max(0, totalPages - 1);
    const rawPageParam = searchParams.get("page")?.trim() ?? "";

    let initialPage = 0;
    if (rawPageParam && /^\d+$/.test(rawPageParam)) {
      initialPage = Math.min(maxPage, Number.parseInt(rawPageParam, 10));
    } else if (typeof data.current_page === "number" && data.current_page > 0) {
      initialPage = Math.min(maxPage, data.current_page);
    } else if (
      typeof data.progress === "number" &&
      data.progress > 0 &&
      totalPages > 1
    ) {
      initialPage = Math.min(
        maxPage,
        Math.max(0, Math.round((data.progress / 100) * maxPage)),
      );
    }

    setCurrentPage(initialPage);
    setHydratedBookId(bookIdStr);
  }, [data, bookIdStr, hydratedBookId, totalPages, searchParams]);

  // Persist reading progress & current_page after initial hydration completes.
  useEffect(() => {
    if (!bookIdStr || !userId || !content || hydratedBookId !== bookIdStr) {
      return;
    }
    const progress =
      totalPages > 1 ? Math.round((currentPage / (totalPages - 1)) * 100) : 100;
    updateCurrentBook({
      user_id: userId,
      book_id: bookIdStr,
      progress,
      current_page: currentPage,
    });
  }, [
    currentPage,
    bookIdStr,
    userId,
    content,
    hydratedBookId,
    totalPages,
    updateCurrentBook,
  ]);

  // Track reading duration every 30s and on unmount when elapsed >= 5s.
  useEffect(() => {
    if (!userId || !bookIdStr) return;
    let lastFlushAt = Date.now();

    const flush = () => {
      const now = Date.now();
      const elapsedSeconds = Math.floor((now - lastFlushAt) / 1000);
      if (elapsedSeconds < ACTIVITY_MIN_SECONDS) return;
      lastFlushAt = now;
      recordActivityRef.current({
        user_id: userId,
        book_id: bookIdStr,
        duration_seconds: elapsedSeconds,
        pages_read: 0,
      });
    };

    const intervalId = window.setInterval(flush, ACTIVITY_INTERVAL_MS);
    return () => {
      window.clearInterval(intervalId);
      flush();
    };
  }, [userId, bookIdStr]);

  const computeOffsets = useCallback(
    (text: string) => {
      const pageText = currentSlice?.text ?? "";
      const baseOffset = currentSlice?.startOffset ?? 0;
      const idx = pageText.indexOf(text);
      const startOffset = idx >= 0 ? baseOffset + idx : baseOffset;
      return { startOffset, endOffset: startOffset + text.length };
    },
    [currentSlice],
  );

  const handleSelectionChange = useCallback(
    (text: string, x: number, y: number) => {
      if (text) setSelection({ text, x, y });
      else setSelection(null);
    },
    [],
  );

  const handleAiAssist = useCallback((text: string) => {
    setAiState({ selectedText: text });
    setSelection(null);
    setPopoverState(null);
  }, []);

  const handleQuickHighlight = useCallback(
    (text: string, color: HighlightColor) => {
      setSelection(null);
      if (!userId || !bookIdStr) {
        showToast("登录后可保存划线");
        return;
      }
      const { startOffset, endOffset } = computeOffsets(text);
      createHighlight(
        {
          user_id: userId,
          book_id: bookIdStr,
          selected_text: text,
          note: "",
          color,
          page_index: currentPage,
          start_offset: startOffset,
          end_offset: endOffset,
          chapter_title: currentChapterTitle,
        },
        {
          onSuccess: () => showToast("已添加高亮"),
          onError: () => showToast("高亮保存失败"),
        },
      );
    },
    [
      userId,
      bookIdStr,
      computeOffsets,
      createHighlight,
      currentPage,
      currentChapterTitle,
      showToast,
    ],
  );

  const handleOpenCreateNote = useCallback((text: string) => {
    setSelection(null);
    setPopoverState({ mode: "create", text });
  }, []);

  const handleCopyText = useCallback(
    (text: string) => {
      setSelection(null);
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        navigator.clipboard
          .writeText(text)
          .then(() => showToast("已复制到剪贴板"))
          .catch(() => showToast("复制失败"));
      } else {
        showToast("已复制到剪贴板");
      }
    },
    [showToast],
  );

  const handleHighlightClick = useCallback(
    (highlightId: string) => {
      const target = bookHighlights.find((h) => h.id === highlightId);
      if (!target) return;
      setPopoverState({ mode: "edit", highlight: target });
    },
    [bookHighlights],
  );

  const handleSavePopover = useCallback(
    (note: string, color: HighlightColor) => {
      if (!popoverState) return;
      if (!userId || !bookIdStr) {
        showToast("登录后可保存笔记");
        setPopoverState(null);
        return;
      }

      if (popoverState.mode === "create") {
        const { startOffset, endOffset } = computeOffsets(popoverState.text);
        createHighlight(
          {
            user_id: userId,
            book_id: bookIdStr,
            selected_text: popoverState.text,
            note,
            color,
            page_index: currentPage,
            start_offset: startOffset,
            end_offset: endOffset,
            chapter_title: currentChapterTitle,
          },
          {
            onSuccess: () => {
              showToast("笔记已保存");
              setPopoverState(null);
            },
            onError: () => showToast("笔记保存失败"),
          },
        );
      } else {
        updateHighlight(
          { id: popoverState.highlight.id, data: { note, color } },
          {
            onSuccess: () => {
              showToast("笔记已更新");
              setPopoverState(null);
            },
            onError: () => showToast("笔记更新失败"),
          },
        );
      }
    },
    [
      popoverState,
      userId,
      bookIdStr,
      computeOffsets,
      createHighlight,
      updateHighlight,
      currentPage,
      currentChapterTitle,
      showToast,
    ],
  );

  const handleDeletePopover = useCallback(() => {
    if (!popoverState || popoverState.mode !== "edit") return;
    deleteHighlight(popoverState.highlight.id, {
      onSuccess: () => {
        showToast("已删除划线");
        setPopoverState(null);
      },
      onError: () => showToast("删除失败"),
    });
  }, [popoverState, deleteHighlight, showToast]);

  const handleSaveAiNote = useCallback(
    (quote: string, note: string) => {
      if (!userId || !bookIdStr) {
        showToast("登录后可保存笔记");
        return;
      }
      const selectedText = quote.trim() || currentExcerpt || data?.title || "";
      if (!selectedText) return;
      const { startOffset, endOffset } = computeOffsets(selectedText);
      createHighlight(
        {
          user_id: userId,
          book_id: bookIdStr,
          selected_text: selectedText,
          note,
          color: "amber",
          page_index: currentPage,
          start_offset: startOffset,
          end_offset: endOffset,
          chapter_title: currentChapterTitle,
        },
        {
          onSuccess: () => showToast("已存为笔记"),
          onError: () => showToast("保存笔记失败"),
        },
      );
    },
    [
      userId,
      bookIdStr,
      currentExcerpt,
      data?.title,
      computeOffsets,
      createHighlight,
      currentPage,
      currentChapterTitle,
      showToast,
    ],
  );

  const handleToggleBookmark = useCallback(() => {
    if (!userId || !bookIdStr) {
      showToast("登录后可使用书签");
      return;
    }
    toggleBookmark(
      {
        pageIndex: currentPage,
        chapterTitle: currentChapterTitle,
        excerpt: currentExcerpt,
        existingBookmark: currentBookmark,
      },
      {
        onSuccess: (res) =>
          showToast(res.action === "created" ? "已添加书签" : "已移除书签"),
        onError: () => showToast("书签操作失败"),
      },
    );
  }, [
    userId,
    bookIdStr,
    toggleBookmark,
    currentPage,
    currentChapterTitle,
    currentExcerpt,
    currentBookmark,
    showToast,
  ]);

  const handleNavigateToc = useCallback((pageIndex: number) => {
    setCurrentPage(pageIndex);
    setShowMobileToc(false);
  }, []);

  const jumpSearchMatch = useCallback(
    (direction: -1 | 1) => {
      if (searchMatchPages.length === 0) return;
      const currentIdx = searchMatchPages.indexOf(currentPage);
      let targetIdx: number;
      if (currentIdx === -1) {
        if (direction === 1) {
          targetIdx = searchMatchPages.findIndex((p) => p > currentPage);
          if (targetIdx === -1) targetIdx = 0;
        } else {
          targetIdx = searchMatchPages.length - 1;
          for (let i = searchMatchPages.length - 1; i >= 0; i--) {
            const p = searchMatchPages[i];
            if (p !== undefined && p < currentPage) {
              targetIdx = i;
              break;
            }
          }
        }
      } else {
        targetIdx =
          (currentIdx + direction + searchMatchPages.length) %
          searchMatchPages.length;
      }
      const nextPage = searchMatchPages[targetIdx];
      if (nextPage !== undefined) {
        setCurrentPage(nextPage);
      }
    },
    [searchMatchPages, currentPage],
  );

  if (isLoading) {
    return (
      <div
        className="flex h-screen items-center justify-center transition-colors"
        style={{ backgroundColor: palette.pageBg, color: palette.mutedText }}
      >
        <span>加载中…</span>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div
        className="flex h-screen flex-col items-center justify-center gap-4 transition-colors"
        style={{ backgroundColor: palette.pageBg, color: palette.text }}
      >
        <span style={{ color: palette.accent }}>加载失败，请返回书架重试</span>
        <Link
          to="/"
          className="rounded-lg border px-4 py-1.5 text-sm transition hover:opacity-80"
          style={{ borderColor: palette.border, color: palette.text }}
        >
          ← 返回书架
        </Link>
      </div>
    );
  }

  const activeHighlight =
    popoverState?.mode === "edit" ? popoverState.highlight : null;

  return (
    <div
      data-theme={prefs.theme}
      className="flex h-screen flex-col transition-colors"
      style={{
        backgroundColor: palette.pageBg,
        color: palette.text,
        colorScheme: prefs.theme === "dark" ? "dark" : "light",
      }}
    >
      <header
        className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2.5 transition-colors sm:px-6"
        style={{
          backgroundColor: palette.surfaceBg,
          borderColor: palette.border,
          color: palette.text,
        }}
      >
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Link
            to="/"
            className="shrink-0 text-sm transition hover:opacity-80"
            style={{ color: palette.mutedText }}
            aria-label="返回书架"
          >
            ← 书架
          </Link>
          <span
            aria-hidden="true"
            className="shrink-0 opacity-25"
            style={{ color: palette.text }}
          >
            |
          </span>
          <h1
            className="truncate text-sm font-medium"
            style={{ color: palette.text }}
          >
            {data.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1 sm:gap-2">
          <button
            type="button"
            aria-label="目录"
            aria-expanded={showMobileToc}
            onClick={() => setShowMobileToc((v) => !v)}
            className="rounded-lg px-2 py-1 text-xs transition hover:opacity-80 md:hidden"
            style={{
              color: showMobileToc ? palette.accent : palette.mutedText,
              backgroundColor: showMobileToc ? palette.pageBg : "transparent",
            }}
          >
            目录
          </button>

          <button
            type="button"
            aria-label="搜索"
            aria-expanded={showSearch}
            onClick={() => {
              setShowSearch((v) => {
                const next = !v;
                if (!next) setSearchQuery("");
                return next;
              });
            }}
            className="rounded-lg px-2 py-1 text-xs transition hover:opacity-80"
            style={{
              color: showSearch ? palette.accent : palette.mutedText,
              backgroundColor: showSearch ? palette.pageBg : "transparent",
            }}
          >
            🔍 搜索
          </button>

          <button
            type="button"
            aria-label={currentBookmark ? "已加书签" : "书签"}
            aria-pressed={Boolean(currentBookmark)}
            onClick={handleToggleBookmark}
            className="rounded-lg px-2 py-1 text-xs transition hover:opacity-80"
            style={{
              color: currentBookmark ? palette.accent : palette.mutedText,
              backgroundColor: currentBookmark ? palette.pageBg : "transparent",
            }}
          >
            {currentBookmark ? "🔖 已加书签" : "书签"}
          </button>

          <button
            type="button"
            aria-label="笔记"
            aria-expanded={showNotes}
            onClick={() => setShowNotes((v) => !v)}
            className="rounded-lg px-2 py-1 text-xs transition hover:opacity-80"
            style={{
              color: showNotes ? palette.accent : palette.mutedText,
              backgroundColor: showNotes ? palette.pageBg : "transparent",
            }}
          >
            📝 笔记
          </button>

          <button
            type="button"
            aria-label="会意"
            onClick={() => setAiState({ selectedText: "" })}
            className="rounded-lg px-2.5 py-1 text-xs font-medium transition hover:opacity-85"
            style={{
              color: palette.accent,
              backgroundColor: palette.pageBg,
              border: `1px solid ${palette.border}`,
            }}
          >
            ✨ 会意
          </button>

          <button
            type="button"
            aria-label="设置"
            aria-expanded={showPrefs}
            onClick={() => setShowPrefs((v) => !v)}
            className="rounded-lg px-2 py-1 text-xs transition hover:opacity-80"
            style={{
              color: showPrefs ? palette.accent : palette.mutedText,
              backgroundColor: showPrefs ? palette.pageBg : "transparent",
            }}
          >
            ⚙ 设置
          </button>
        </div>
      </header>

      {showSearch && (
        <div
          className="flex flex-wrap items-center gap-2 border-b px-4 py-2 transition-colors sm:px-6"
          style={{
            backgroundColor: palette.surfaceBg,
            borderColor: palette.border,
          }}
        >
          <input
            type="search"
            aria-label="搜索书内内容"
            value={searchQuery}
            onChange={(event) => {
              const next = event.target.value;
              setSearchQuery(next);
              const q = next.trim().toLowerCase();
              if (q) {
                const firstMatch = slices.findIndex((s) =>
                  s.text.toLowerCase().includes(q),
                );
                if (firstMatch >= 0 && firstMatch !== currentPage) {
                  setCurrentPage(firstMatch);
                }
              }
            }}
            placeholder="搜索书内文字…"
            className="min-w-[180px] flex-1 rounded-lg border px-3 py-1.5 text-xs focus:outline-none focus:ring-1 sm:max-w-xs"
            style={{
              backgroundColor: palette.pageBg,
              borderColor: palette.border,
              color: palette.text,
            }}
          />
          {searchQuery.trim() && (
            <>
              <span className="text-xs" style={{ color: palette.mutedText }}>
                {searchMatchPages.length > 0
                  ? `匹配 ${searchMatchPages.length} 页`
                  : "未找到匹配"}
              </span>
              {searchMatchPages.length > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="上一处匹配"
                    onClick={() => jumpSearchMatch(-1)}
                    className="rounded border px-2 py-1 text-xs transition hover:opacity-80"
                    style={{
                      borderColor: palette.border,
                      color: palette.text,
                    }}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label="下一处匹配"
                    onClick={() => jumpSearchMatch(1)}
                    className="rounded border px-2 py-1 text-xs transition hover:opacity-80"
                    style={{
                      borderColor: palette.border,
                      color: palette.text,
                    }}
                  >
                    ↓
                  </button>
                </div>
              )}
            </>
          )}
          <button
            type="button"
            aria-label="关闭搜索"
            onClick={() => {
              setShowSearch(false);
              setSearchQuery("");
            }}
            className="ml-auto text-xs transition hover:opacity-80"
            style={{ color: palette.mutedText }}
          >
            关闭
          </button>
        </div>
      )}

      {showPrefs && (
        <div
          className="border-b px-4 py-3 transition-colors sm:px-6"
          style={{
            backgroundColor: palette.surfaceBg,
            borderColor: palette.border,
          }}
        >
          <ReaderPrefsPanel prefs={prefs} onPrefsChange={setPrefs} />
        </div>
      )}

      <div className="relative flex flex-1 overflow-hidden">
        {showMobileToc && (
          <button
            type="button"
            tabIndex={-1}
            aria-label="关闭目录遮罩"
            onClick={() => setShowMobileToc(false)}
            className="fixed inset-0 z-30 bg-black/30 md:hidden"
          />
        )}

        <aside
          className={`shrink-0 transition-transform md:static md:block md:w-56 ${
            showMobileToc
              ? "fixed inset-y-0 left-0 z-40 block w-64 shadow-2xl"
              : "hidden"
          }`}
          style={{
            backgroundColor: palette.pageBg,
            borderColor: palette.border,
          }}
        >
          <TocSidebar
            content={content}
            currentPage={currentPage}
            onNavigate={handleNavigateToc}
            charsPerPage={CHARS_PER_PAGE}
            theme={prefs.theme}
            {...(data.toc ? { toc: data.toc } : {})}
          />
        </aside>

        <main className="flex-1 overflow-hidden">
          <ReaderContent
            content={content}
            currentPage={currentPage}
            fontSize={prefs.fontSize}
            onPageChange={setCurrentPage}
            onSelectionChange={handleSelectionChange}
            charsPerPage={CHARS_PER_PAGE}
            theme={prefs.theme}
            lineHeight={prefs.lineHeight}
            fontFamily={prefs.fontFamily}
            highlights={bookHighlights}
            onHighlightClick={handleHighlightClick}
            searchQuery={showSearch ? searchQuery : ""}
          />
        </main>
      </div>

      <NotesDrawer
        isOpen={showNotes}
        onClose={() => setShowNotes(false)}
        highlights={bookHighlights}
        bookmarks={bookmarks}
        theme={prefs.theme}
        onJumpToPage={(pageIndex) => {
          setCurrentPage(pageIndex);
          setShowNotes(false);
        }}
        onDeleteHighlight={(id) =>
          deleteHighlight(id, {
            onSuccess: () => showToast("已删除划线"),
          })
        }
        onEditHighlight={(highlight) => {
          setPopoverState({ mode: "edit", highlight });
        }}
        onDeleteBookmark={(id) =>
          deleteBookmark(id, {
            onSuccess: () => showToast("已删除书签"),
          })
        }
      />

      {selection !== null && (
        <SelectionMenu
          selectedText={selection.text}
          position={{ x: selection.x, y: selection.y }}
          onAiAssist={handleAiAssist}
          onHighlight={handleQuickHighlight}
          onAddNote={handleOpenCreateNote}
          onCopy={handleCopyText}
          onClose={() => setSelection(null)}
        />
      )}

      {popoverState !== null && (
        <HighlightPopover
          mode={popoverState.mode}
          selectedText={
            popoverState.mode === "create"
              ? popoverState.text
              : popoverState.highlight.selected_text
          }
          initialNote={activeHighlight?.note ?? ""}
          initialColor={
            activeHighlight
              ? normalizeHighlightColor(activeHighlight.color)
              : "amber"
          }
          theme={prefs.theme}
          isSaving={isCreatingHighlight || isUpdatingHighlight}
          onSave={handleSavePopover}
          onAskAi={handleAiAssist}
          onCancel={() => setPopoverState(null)}
          {...(popoverState.mode === "edit"
            ? { onDelete: handleDeletePopover }
            : {})}
        />
      )}

      {aiState !== null && (
        <AiOverlay
          selectedText={aiState.selectedText}
          bookContext={data.title}
          theme={prefs.theme}
          onClose={() => setAiState(null)}
          onSaveNote={handleSaveAiNote}
          {...(userId ? { userId } : {})}
          {...(bookIdStr ? { bookId: bookIdStr } : {})}
        />
      )}

      {toast && (
        <output
          aria-live="polite"
          className="pointer-events-none fixed bottom-16 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#2C2C2C] px-4 py-1.5 text-xs text-white shadow-lg"
        >
          {toast}
        </output>
      )}
    </div>
  );
}
