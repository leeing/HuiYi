import { paginateWithOffsets } from "@/lib/paginate";
import {
  DEFAULT_FONT_FAMILY,
  DEFAULT_LINE_HEIGHT,
  FONT_FAMILY_STACKS,
  THEME_STYLES,
} from "@/lib/readerPrefs";
import type { ReaderFontFamily, ReaderTheme } from "@/lib/readerPrefs";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { MouseEvent, ReactNode, TouchEvent } from "react";

const DEFAULT_CHARS_PER_PAGE = 800;
const SWIPE_THRESHOLD_PX = 50;
const EDGE_CLICK_RATIO = 0.18;

export interface ReaderHighlight {
  id: string;
  selected_text: string;
  note?: string;
  color: string;
  page_index: number;
}

interface ReaderContentProps {
  content: string;
  currentPage: number;
  fontSize: number;
  onPageChange: (page: number) => void;
  onSelectionChange: (text: string, x: number, y: number) => void;
  charsPerPage?: number;
  theme?: ReaderTheme;
  lineHeight?: number;
  fontFamily?: ReaderFontFamily;
  highlights?: ReaderHighlight[];
  onHighlightClick?: (id: string) => void;
  searchQuery?: string;
}

interface HighlightSwatch {
  bg: string;
  border: string;
  dot: string;
}

const HIGHLIGHT_SWATCHES_LIGHT: Record<string, HighlightSwatch> = {
  amber: {
    bg: "rgba(217, 164, 65, 0.24)",
    border: "rgba(180, 125, 30, 0.55)",
    dot: "#B47D1E",
  },
  sage: {
    bg: "rgba(104, 145, 112, 0.24)",
    border: "rgba(74, 115, 82, 0.55)",
    dot: "#4A7352",
  },
  rose: {
    bg: "rgba(196, 107, 107, 0.22)",
    border: "rgba(166, 77, 77, 0.55)",
    dot: "#A64D4D",
  },
  indigo: {
    bg: "rgba(92, 116, 161, 0.22)",
    border: "rgba(68, 90, 132, 0.55)",
    dot: "#445A84",
  },
};

const HIGHLIGHT_SWATCHES_DARK: Record<string, HighlightSwatch> = {
  amber: {
    bg: "rgba(217, 164, 65, 0.3)",
    border: "rgba(235, 188, 95, 0.65)",
    dot: "#EBC05F",
  },
  sage: {
    bg: "rgba(110, 166, 120, 0.28)",
    border: "rgba(138, 194, 148, 0.65)",
    dot: "#8AC294",
  },
  rose: {
    bg: "rgba(217, 112, 112, 0.28)",
    border: "rgba(232, 142, 142, 0.65)",
    dot: "#E88E8E",
  },
  indigo: {
    bg: "rgba(112, 138, 196, 0.3)",
    border: "rgba(148, 172, 224, 0.65)",
    dot: "#94ACE0",
  },
};

const DEFAULT_SWATCH_LIGHT: HighlightSwatch = {
  bg: "rgba(217, 164, 65, 0.24)",
  border: "rgba(180, 125, 30, 0.55)",
  dot: "#B47D1E",
};

const DEFAULT_SWATCH_DARK: HighlightSwatch = {
  bg: "rgba(217, 164, 65, 0.3)",
  border: "rgba(235, 188, 95, 0.65)",
  dot: "#EBC05F",
};

function getHighlightSwatch(color: string, isDark: boolean): HighlightSwatch {
  if (isDark) {
    return HIGHLIGHT_SWATCHES_DARK[color] ?? DEFAULT_SWATCH_DARK;
  }
  return HIGHLIGHT_SWATCHES_LIGHT[color] ?? DEFAULT_SWATCH_LIGHT;
}

type TextSpan =
  | {
      kind: "highlight";
      start: number;
      end: number;
      highlight: ReaderHighlight;
    }
  | { kind: "search"; start: number; end: number };

function overlapsExisting(
  start: number,
  end: number,
  spans: TextSpan[],
): boolean {
  for (const existing of spans) {
    if (start < existing.end && end > existing.start) return true;
  }
  return false;
}

function buildTextSpans(
  pageText: string,
  pageHighlights: ReaderHighlight[],
  searchQuery: string | undefined,
): TextSpan[] {
  if (!pageText) return [];
  const accepted: TextSpan[] = [];

  for (const highlight of pageHighlights) {
    const needle = highlight.selected_text;
    if (!needle) continue;
    let searchFrom = 0;
    while (searchFrom < pageText.length) {
      const idx = pageText.indexOf(needle, searchFrom);
      if (idx === -1) break;
      const end = idx + needle.length;
      if (!overlapsExisting(idx, end, accepted)) {
        accepted.push({ kind: "highlight", start: idx, end, highlight });
        break;
      }
      searchFrom = idx + 1;
    }
  }

  const trimmedQuery = searchQuery?.trim() ?? "";
  if (trimmedQuery.length > 0) {
    const lowerText = pageText.toLowerCase();
    const lowerQuery = trimmedQuery.toLowerCase();
    let searchFrom = 0;
    while (searchFrom < lowerText.length) {
      const idx = lowerText.indexOf(lowerQuery, searchFrom);
      if (idx === -1) break;
      const end = idx + trimmedQuery.length;
      if (!overlapsExisting(idx, end, accepted)) {
        accepted.push({ kind: "search", start: idx, end });
      }
      searchFrom = end;
    }
  }

  accepted.sort((a, b) => a.start - b.start);
  return accepted;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  const attr = target.getAttribute("contenteditable");
  return attr === "" || attr === "true";
}

function isButtonLikeTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.closest("button, a, [role='button']") !== null;
}

export default function ReaderContent({
  content,
  currentPage,
  fontSize,
  onPageChange,
  onSelectionChange,
  charsPerPage = DEFAULT_CHARS_PER_PAGE,
  theme = "light",
  lineHeight = DEFAULT_LINE_HEIGHT,
  fontFamily = DEFAULT_FONT_FAMILY,
  highlights,
  onHighlightClick,
  searchQuery,
}: ReaderContentProps) {
  const pages = useMemo(
    () => paginateWithOffsets(content, charsPerPage),
    [content, charsPerPage],
  );
  const totalPages = pages.length;
  const pageText = pages[currentPage]?.text ?? "";
  const palette = THEME_STYLES[theme];
  const isDark = theme === "dark";
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const pageHighlights = useMemo(
    () =>
      (highlights ?? []).filter(
        (h) => h.page_index === currentPage && h.selected_text.length > 0,
      ),
    [highlights, currentPage],
  );

  const spans = useMemo(
    () => buildTextSpans(pageText, pageHighlights, searchQuery),
    [pageText, pageHighlights, searchQuery],
  );

  const goPrev = useCallback(() => {
    if (currentPage > 0) onPageChange(currentPage - 1);
  }, [currentPage, onPageChange]);

  const goNext = useCallback(() => {
    if (currentPage < totalPages - 1) onPageChange(currentPage + 1);
  }, [currentPage, totalPages, onPageChange]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;

      if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        event.preventDefault();
        goPrev();
      } else if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        event.preventDefault();
        goNext();
      } else if (event.key === " " || event.code === "Space") {
        if (isButtonLikeTarget(event.target)) return;
        event.preventDefault();
        goNext();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [goPrev, goNext]);

  const handleMouseUp = useCallback(() => {
    const selection = window.getSelection();
    const text = selection?.toString().trim() ?? "";
    if (!text) return;
    const range = selection?.getRangeAt(0);
    const rect = range?.getBoundingClientRect();
    onSelectionChange(text, rect?.left ?? 0, (rect?.top ?? 0) - 40);
  }, [onSelectionChange]);

  const handleTouchStart = useCallback((event: TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  }, []);

  const handleTouchEnd = useCallback(
    (event: TouchEvent<HTMLDivElement>) => {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      const touch = event.changedTouches[0];
      if (!start || !touch) return;

      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) goNext();
        else goPrev();
      }
    },
    [goNext, goPrev],
  );

  const handleContainerClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("[data-highlight-id], button, a")
      ) {
        return;
      }
      const selected = window.getSelection()?.toString().trim() ?? "";
      if (selected.length > 0) return;

      const rect = event.currentTarget.getBoundingClientRect();
      if (rect.width <= 0) return;
      const relX = (event.clientX - rect.left) / rect.width;
      if (relX <= EDGE_CLICK_RATIO) {
        goPrev();
      } else if (relX >= 1 - EDGE_CLICK_RATIO) {
        goNext();
      }
    },
    [goPrev, goNext],
  );

  const renderedContent = useMemo<ReactNode>(() => {
    if (spans.length === 0) return pageText;

    const nodes: ReactNode[] = [];
    let cursor = 0;

    for (const span of spans) {
      if (span.start > cursor) {
        nodes.push(pageText.slice(cursor, span.start));
      }
      const slice = pageText.slice(span.start, span.end);
      if (span.kind === "highlight") {
        const { highlight } = span;
        const swatch = getHighlightSwatch(highlight.color, isDark);
        const hasNote = Boolean(highlight.note?.trim());
        nodes.push(
          <button
            key={`hl-${highlight.id}-${span.start}`}
            type="button"
            data-highlight-id={highlight.id}
            title={hasNote ? highlight.note : undefined}
            aria-label={hasNote ? `划线笔记：${highlight.note}` : "划线"}
            onClick={(event) => {
              event.stopPropagation();
              onHighlightClick?.(highlight.id);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.stopPropagation();
              }
            }}
            className="inline cursor-pointer select-text border-0 bg-transparent p-0 text-left align-baseline transition hover:brightness-95"
            style={{
              font: "inherit",
              color: "inherit",
              lineHeight: "inherit",
              letterSpacing: "inherit",
            }}
          >
            <mark
              className="rounded-sm border-b px-0.5"
              style={{
                backgroundColor: swatch.bg,
                borderBottomColor: swatch.border,
                color: palette.text,
              }}
            >
              {slice}
              {hasNote && (
                <span
                  data-testid={`highlight-note-dot-${highlight.id}`}
                  aria-hidden="true"
                  className="ml-0.5 inline-block h-1.5 w-1.5 rounded-full align-super"
                  style={{ backgroundColor: swatch.dot }}
                />
              )}
            </mark>
          </button>,
        );
      } else {
        nodes.push(
          <mark
            key={`srch-${span.start}`}
            data-search-match="true"
            className="rounded-sm px-0.5"
            style={{
              backgroundColor: isDark
                ? "rgba(250, 204, 21, 0.35)"
                : "rgba(250, 204, 21, 0.45)",
              color: palette.text,
            }}
          >
            {slice}
          </mark>,
        );
      }
      cursor = span.end;
    }

    if (cursor < pageText.length) {
      nodes.push(pageText.slice(cursor));
    }

    return nodes;
  }, [spans, pageText, isDark, palette.text, onHighlightClick]);

  return (
    <div
      data-theme={theme}
      className="flex h-full flex-col transition-colors"
      style={{ backgroundColor: palette.pageBg, color: palette.text }}
    >
      {/* Text area */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: keyboard page-turning is handled globally on window */}
      <div
        data-testid="reader-text-area"
        className="flex-1 overflow-y-auto px-8 py-6"
        style={{
          fontSize: `${fontSize}px`,
          lineHeight,
          fontFamily: FONT_FAMILY_STACKS[fontFamily],
          color: palette.text,
        }}
        onMouseUp={handleMouseUp}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onClick={handleContainerClick}
      >
        <p className="whitespace-pre-wrap" style={{ color: palette.text }}>
          {renderedContent}
        </p>
      </div>

      {/* Pagination controls */}
      <div
        className="flex items-center justify-center gap-6 border-t py-3"
        style={{ borderColor: palette.border }}
      >
        <button
          type="button"
          aria-label="上一页"
          onClick={goPrev}
          disabled={currentPage <= 0}
          className="rounded-lg px-4 py-1.5 text-sm transition hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-30"
          style={{ color: palette.mutedText }}
        >
          ← 上一页
        </button>

        <span
          className="text-sm tabular-nums"
          style={{ color: palette.mutedText }}
        >
          {currentPage + 1} / {totalPages}
        </span>

        <button
          type="button"
          aria-label="下一页"
          onClick={goNext}
          disabled={currentPage >= totalPages - 1}
          className="rounded-lg px-4 py-1.5 text-sm transition hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-30"
          style={{ color: palette.mutedText }}
        >
          下一页 →
        </button>
      </div>
    </div>
  );
}
