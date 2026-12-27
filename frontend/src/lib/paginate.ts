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

const MAX_HEADING_LENGTH = 40;

const CHAPTER_HEADING_PATTERNS: readonly RegExp[] = [
  /^第[一二三四五六七八九十百千万零〇两\d]+[章节回卷篇部集]/,
  /^(序|序言|前言|引言|引子|楔子|自序|后记|尾声|番外|结语)(\s.*)?$/,
  /^(Chapter|Part|Section|Book)\s+[\dIVXLCDM]+.*/i,
  /^(Prologue|Epilogue|Introduction|Preface).*/i,
];

function isChapterHeadingLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_HEADING_LENGTH) {
    return false;
  }
  return CHAPTER_HEADING_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function getFullLineAt(content: string, lineStart: number): string {
  const nextNewline = content.indexOf("\n", lineStart);
  const lineEnd = nextNewline === -1 ? content.length : nextNewline;
  return content.slice(lineStart, lineEnd).trim();
}

function adjustForTrailingHeading(
  content: string,
  cursor: number,
  boundary: number,
): number {
  let adjusted = boundary;
  while (adjusted > 0) {
    const candidate = content.slice(cursor, cursor + adjusted).trimEnd();
    const lastNewline = candidate.lastIndexOf("\n");
    const lineStart = cursor + (lastNewline === -1 ? 0 : lastNewline + 1);
    const fullLine = getFullLineAt(content, lineStart);
    if (!isChapterHeadingLine(fullLine)) {
      return adjusted;
    }
    if (lastNewline === -1) {
      return boundary;
    }
    const preceding = candidate.slice(0, lastNewline).trimEnd();
    if (preceding.length === 0) {
      return boundary;
    }
    adjusted = preceding.length;
  }
  return boundary;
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
 * 4. If the slice ends with a standalone short chapter heading line and has
 *    preceding body text on the same page, move the boundary before the heading
 *    so it stays with its chapter body on the next page.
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

    boundary = adjustForTrailingHeading(content, cursor, boundary);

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
