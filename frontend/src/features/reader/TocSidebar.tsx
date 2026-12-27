import { paginateWithOffsets } from "@/lib/paginate";
import type { PageSlice } from "@/lib/paginate";
import { THEME_STYLES } from "@/lib/readerPrefs";
import type { ReaderTheme } from "@/lib/readerPrefs";
import { useMemo } from "react";

const DEFAULT_CHARS_PER_PAGE = 800;

const CJK_NUMBERED_CHAPTER_RE =
  /^第[一二三四五六七八九十百千万零〇两\d]+[章节回卷篇部集][^\n]*/;
const CJK_SPECIAL_HEADING_RE =
  /^(序|序言|前言|引言|引子|楔子|自序|后记|尾声|番外|结语)(\s.*)?$/;
const EN_NUMBERED_HEADING_RE = /^(Chapter|Part|Section|Book)\s+[\dIVXLCDM]+.*/i;
const EN_SPECIAL_HEADING_RE = /^(Prologue|Epilogue|Introduction|Preface).*/i;
const CJK_ENUM_HEADING_RE = /^[一二三四五六七八九十百]+[、.．]\s*\S+/;

const SUBLEVEL_HEADING_RE =
  /^(第[一二三四五六七八九十百千万零〇两\d]+节|Section\s+[\dIVXLCDM]+|[一二三四五六七八九十百]+[、.．]\s*\S+)/i;

export interface BackendTocItem {
  title: string;
  char_offset: number;
  level?: number;
}

interface TocEntry {
  title: string;
  pageIndex: number;
  level: number;
}

interface TocSidebarProps {
  content: string;
  currentPage: number;
  onNavigate: (pageIndex: number) => void;
  charsPerPage?: number;
  toc?: BackendTocItem[];
  theme?: ReaderTheme;
}

function offsetToPageIndex(offset: number, slices: PageSlice[]): number {
  let pageIndex = 0;
  for (let i = 0; i < slices.length; i++) {
    const slice = slices[i];
    if (slice !== undefined && slice.startOffset <= offset) {
      pageIndex = i;
    } else {
      break;
    }
  }
  return pageIndex;
}

function matchesHeading(trimmed: string): boolean {
  return (
    CJK_NUMBERED_CHAPTER_RE.test(trimmed) ||
    CJK_SPECIAL_HEADING_RE.test(trimmed) ||
    EN_NUMBERED_HEADING_RE.test(trimmed) ||
    EN_SPECIAL_HEADING_RE.test(trimmed) ||
    CJK_ENUM_HEADING_RE.test(trimmed)
  );
}

function extractClientToc(content: string, slices: PageSlice[]): TocEntry[] {
  const entries: TocEntry[] = [];
  const lineRe = /^.*$/gm;

  for (const match of content.matchAll(lineRe)) {
    const line = match[0];
    const trimmed = line.trim();
    if (!trimmed || !matchesHeading(trimmed)) continue;

    const charPos = match.index ?? 0;
    const level = SUBLEVEL_HEADING_RE.test(trimmed) ? 2 : 1;
    entries.push({
      title: trimmed,
      pageIndex: offsetToPageIndex(charPos, slices),
      level,
    });
  }

  return entries;
}

export default function TocSidebar({
  content,
  currentPage,
  onNavigate,
  charsPerPage = DEFAULT_CHARS_PER_PAGE,
  toc,
  theme = "light",
}: TocSidebarProps) {
  const palette = THEME_STYLES[theme];

  const entries = useMemo<TocEntry[]>(() => {
    const slices = paginateWithOffsets(content, charsPerPage);
    if (toc && toc.length > 0) {
      return toc.map((item) => ({
        title: item.title,
        pageIndex: offsetToPageIndex(item.char_offset, slices),
        level: item.level ?? 1,
      }));
    }
    return extractClientToc(content, slices);
  }, [content, charsPerPage, toc]);

  // Determine which chapter is currently active: the first chapter on the
  // highest page number that is still <= currentPage.
  const activeIndex = useMemo(() => {
    let active = 0;
    let activePageIndex = -1;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (
        entry !== undefined &&
        entry.pageIndex <= currentPage &&
        entry.pageIndex > activePageIndex
      ) {
        active = i;
        activePageIndex = entry.pageIndex;
      }
    }
    return active;
  }, [entries, currentPage]);

  return (
    <nav
      aria-label="目录"
      data-theme={theme}
      className="flex h-full flex-col overflow-y-auto border-r transition-colors"
      style={{
        backgroundColor: palette.pageBg,
        borderColor: palette.border,
        color: palette.text,
      }}
    >
      <div
        className="border-b px-4 py-3"
        style={{ borderColor: palette.border }}
      >
        <h2 className="text-sm font-semibold" style={{ color: palette.text }}>
          目录
        </h2>
      </div>

      {entries.length === 0 ? (
        <p className="px-4 py-6 text-sm" style={{ color: palette.mutedText }}>
          暂无目录
        </p>
      ) : (
        <ul className="flex flex-col py-2">
          {entries.map((entry, i) => {
            const isActive = i === activeIndex;
            const indentRem =
              1 + Math.max(0, Math.min(entry.level - 1, 3)) * 0.75;
            return (
              <li key={`${entry.pageIndex}-${i}-${entry.title}`}>
                <button
                  type="button"
                  aria-current={isActive ? "true" : undefined}
                  onClick={() => onNavigate(entry.pageIndex)}
                  className={`w-full py-2 pr-4 text-left text-sm transition hover:opacity-100 ${
                    isActive ? "font-medium" : "opacity-80"
                  }`}
                  style={{
                    paddingLeft: `${indentRem}rem`,
                    color: isActive ? palette.accent : palette.text,
                    backgroundColor: isActive
                      ? palette.surfaceBg
                      : "transparent",
                  }}
                >
                  {entry.title}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </nav>
  );
}
