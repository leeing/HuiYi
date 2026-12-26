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

/**
 * Split `content` into pages of at most `charsPerPage` characters, tracking
 * each slice's start and end offsets in the original `content` string.
 *
 * Boundary selection:
 * 1. Prefer the last ASCII space when it is at least halfway through the slice.
 * 2. Otherwise search the last 30% of the slice for a newline or sentence-ending
 *    punctuation mark (CJK or ASCII) and break right after it.
 * 3. Fall back to a hard cut at `charsPerPage`.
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
