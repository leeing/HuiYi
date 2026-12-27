import type { TocItem } from "../api/types";

/**
 * A single paginated slice along with its character offsets in the source text.
 */
export interface PageSlice {
  text: string;
  startOffset: number;
  endOffset: number;
}

const CJK_AND_SENTENCE_BREAKS = new Set([
  "\n",
  "。",
  "！",
  "？",
  "；",
  "”",
  "」",
  "）",
  ".",
  "!",
  "?",
  ";",
]);

const ORPHAN_HEADING_MAX_LENGTH = 40;

const ORPHAN_HEADING_PATTERNS: ReadonlyArray<RegExp> = [
  /^第[一二三四五六七八九十百千万零〇两\d]+[章节回卷篇部集](?:[\s:：、.．\-—].*)?$/,
  /^(序|序言|前言|引言|引子|楔子|自序|后记|尾声|番外|结语)(\s.*)?$/,
  /^(Chapter|Part|Section|Book)\s+[\dIVXLCDM]+.*$/i,
  /^(Prologue|Epilogue|Introduction|Preface).*$/i,
];

function isOrphanHeadingLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > ORPHAN_HEADING_MAX_LENGTH) {
    return false;
  }
  return ORPHAN_HEADING_PATTERNS.some((pattern) => pattern.test(trimmed));
}

/**
 * If the current page slice ends with one or more standalone short chapter
 * headings (and has preceding body text on the same page), pull the boundary
 * back before those headings so they stay attached to their following content
 * on the next page.
 */
function pullBackOrphanHeadings(
  content: string,
  cursor: number,
  boundary: number,
): number {
  let nextBoundary = boundary;

  while (true) {
    const pageText = content.slice(cursor, cursor + nextBoundary).trimEnd();
    const lastNewline = pageText.lastIndexOf("\n");
    if (lastNewline === -1) {
      break;
    }

    const preceding = pageText.slice(0, lastNewline).trimEnd();
    if (!preceding) {
      break;
    }

    const headingStart = cursor + lastNewline + 1;
    const nextNewline = content.indexOf("\n", headingStart);
    const fullLineEnd = nextNewline === -1 ? content.length : nextNewline;
    const fullLine = content.slice(headingStart, fullLineEnd);

    if (!isOrphanHeadingLine(fullLine)) {
      break;
    }

    nextBoundary = preceding.length;
  }

  return nextBoundary;
}

/**
 * Split `content` into pages of at most `charsPerPage` characters, tracking
 * each slice's start and end offsets in the original `content` string.
 *
 * Boundary selection:
 * 1. Prefer the last ASCII space when it is at least halfway through the slice.
 * 2. Otherwise search the last 30% of the slice for a newline or sentence-ending
 *    punctuation mark (CJK or ASCII) and break right after it.
 * 3. Fall back to a hard cut at `charsPerPage`.
 * 4. Pull trailing orphaned chapter headings onto the start of the next page
 *    when there is preceding body text on the current page.
 *
 * Always returns at least one element (may be empty string if content is "").
 */
export function paginateWithOffsets(
  content: string,
  charsPerPage: number,
): PageSlice[] {
  if (content.length === 0) {
    return [{ text: "", startOffset: 0, endOffset: 0 }];
  }
  const limit = Math.max(1, Math.floor(charsPerPage));
  if (content.length <= limit) {
    return [{ text: content, startOffset: 0, endOffset: content.length }];
  }

  const pages: PageSlice[] = [];
  const halfLimit = Math.floor(limit * 0.5);
  const cjkSearchStart = Math.floor(limit * 0.7);
  let cursor = 0;

  while (cursor < content.length) {
    const remainingLength = content.length - cursor;
    if (remainingLength <= limit) {
      pages.push({
        text: content.slice(cursor),
        startOffset: cursor,
        endOffset: content.length,
      });
      break;
    }

    const slice = content.slice(cursor, cursor + limit);
    const lastSpace = slice.lastIndexOf(" ");

    let boundary = limit;
    if (lastSpace !== -1 && lastSpace >= halfLimit) {
      boundary = lastSpace;
    } else {
      for (let i = limit - 1; i >= cjkSearchStart; i--) {
        const ch = slice[i];
        if (ch !== undefined && CJK_AND_SENTENCE_BREAKS.has(ch)) {
          boundary = i + 1;
          break;
        }
      }
    }

    boundary = pullBackOrphanHeadings(content, cursor, boundary);

    const text = content.slice(cursor, cursor + boundary).trimEnd();
    pages.push({
      text,
      startOffset: cursor,
      endOffset: cursor + text.length,
    });

    let nextCursor = cursor + boundary;
    while (
      nextCursor < content.length &&
      /\s/.test(content[nextCursor] ?? "")
    ) {
      nextCursor += 1;
    }
    cursor = nextCursor;
  }

  return pages;
}

/**
 * Split `content` into pages of at most `charsPerPage` characters.
 * Always returns at least one element (may be empty string if content is "").
 */
export function paginate(content: string, charsPerPage: number): string[] {
  return paginateWithOffsets(content, charsPerPage).map((slice) => slice.text);
}

const TOC_PATTERNS: ReadonlyArray<{ regex: RegExp; level: number; numberedChinese?: boolean }> = [
  {
    regex: /^第[一二三四五六七八九十百千万零〇两\d]+[卷部篇集](?:[\s:：、.．\-—].*)?$/,
    level: 1,
  },
  {
    regex: /^第[一二三四五六七八九十百千万零〇两\d]+[章节回](?:[\s:：、.．\-—].*)?$/,
    level: 2,
  },
  {
    regex: /^(序|序言|前言|引言|引子|楔子|自序|后记|尾声|番外|结语)(?:[\s:：].*)?$/,
    level: 1,
  },
  {
    regex: /^(Part|Book)\s+[\dIVXLCDM]+(?:[\s:：.\-—].*)?$/i,
    level: 1,
  },
  {
    regex: /^(Chapter|Section)\s+[\dIVXLCDM]+(?:[\s:：.\-—].*)?$/i,
    level: 2,
  },
  {
    regex: /^(Prologue|Epilogue|Introduction|Preface)(?:[\s:：.\-—].*)?$/i,
    level: 1,
  },
  {
    regex: /^[一二三四五六七八九十百]+[、.．]\s*\S+/,
    level: 2,
    numberedChinese: true,
  },
];

const NEAR_DUPLICATE_WINDOW = 30;

function normalizeTitle(title: string): string {
  return title.replace(/[\s:：、.．\-—_]+/g, "").toLowerCase();
}

/**
 * Extract structured CJK and English table-of-contents entries from text,
 * mirroring the backend document parser rules.
 */
export function extractToc(text: string, nativeTitles?: string[]): TocItem[] {
  if (!text) return [];

  const entries: Array<Required<TocItem>> = [];

  let offset = 0;
  const lines = text.split(/(?<=\n)/);
  for (const rawLine of lines) {
    const stripped = rawLine.trim();
    const leadingLen = rawLine.length - rawLine.trimStart().length;
    const lineStart = offset + leadingLen;
    offset += rawLine.length;

    if (!stripped || stripped.length > 80) continue;

    for (const pattern of TOC_PATTERNS) {
      if (pattern.regex.test(stripped)) {
        if (
          pattern.numberedChinese &&
          (stripped.length > 60 || stripped.endsWith("。"))
        ) {
          continue;
        }
        entries.push({
          title: stripped,
          char_offset: lineStart,
          level: pattern.level,
        });
        break;
      }
    }
  }

  if (nativeTitles && nativeTitles.length > 0) {
    let cursor = 0;
    for (const rawTitle of nativeTitles) {
      const title = rawTitle.trim();
      if (!title) continue;
      let pos = text.indexOf(title, cursor);
      if (pos === -1) {
        pos = text.indexOf(title);
      }
      if (pos === -1) continue;
      cursor = pos + title.length;
      entries.push({
        title,
        char_offset: pos,
        level: 1,
      });
    }
  }

  entries.sort((a, b) => a.char_offset - b.char_offset || a.level - b.level);

  const deduped: Array<Required<TocItem>> = [];
  for (const entry of entries) {
    const norm = normalizeTitle(entry.title);
    const duplicate = deduped.some(
      (existing) =>
        normalizeTitle(existing.title) === norm &&
        Math.abs(existing.char_offset - entry.char_offset) <= NEAR_DUPLICATE_WINDOW,
    );
    if (!duplicate) {
      deduped.push(entry);
    }
  }

  if (deduped.length === 0) return [];
  const minLevel = Math.min(...deduped.map((e) => e.level));
  if (minLevel > 1) {
    const shift = minLevel - 1;
    return deduped.map((e) => ({ ...e, level: Math.max(1, e.level - shift) }));
  }
  return deduped;
}

/**
 * Find the page index whose slice contains `charOffset`.
 */
export function findPageForOffset(pages: PageSlice[], charOffset: number): number {
  if (pages.length === 0) return 0;
  for (let i = pages.length - 1; i >= 0; i--) {
    const page = pages[i];
    if (page && page.startOffset <= charOffset) {
      return i;
    }
  }
  return 0;
}

/**
 * Find the active chapter title for a given character offset.
 */
export function findChapterForOffset(toc: TocItem[], charOffset: number): string {
  let active = "";
  for (const item of toc) {
    if (item.char_offset <= charOffset) {
      active = item.title;
    } else {
      break;
    }
  }
  return active;
}
