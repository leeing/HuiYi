import { describe, expect, it } from "vitest";
import { paginate, paginateWithOffsets } from "./paginate";

describe("paginate", () => {
  it("returns a single page when content fits", () => {
    const pages = paginate("hello", 100);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toBe("hello");
  });

  it("splits content across multiple pages", () => {
    const content = "a".repeat(250);
    const pages = paginate(content, 100);
    expect(pages).toHaveLength(3);
    expect(pages[0]).toHaveLength(100);
    expect(pages[1]).toHaveLength(100);
    expect(pages[2]).toHaveLength(50);
  });

  it("does not split mid-word when possible", () => {
    // "hello world foo" with limit 12: should split at word boundary after "hello world" (11 chars)
    const pages = paginate("hello world foo", 12);
    expect(pages[0]).toBe("hello world");
    expect(pages[1]).toBe("foo");
  });

  it("returns [''] for empty string", () => {
    const pages = paginate("", 100);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toBe("");
  });

  it("handles content exactly equal to page size", () => {
    const content = "a".repeat(100);
    const pages = paginate(content, 100);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toHaveLength(100);
  });

  it("falls back to hard cut when no whitespace in range", () => {
    // "abcdefghij" with limit 4: no spaces, so must hard-cut every 4 chars
    const pages = paginate("abcdefghij", 4);
    expect(pages).toHaveLength(3);
    expect(pages[0]).toBe("abcd");
    expect(pages[1]).toBe("efgh");
    expect(pages[2]).toBe("ij");
  });

  it("splits Chinese prose after sentence-ending punctuation in the last 30%", () => {
    // limit 10: search window is [7, 10). Index 7 is "。".
    const content = "一二三四五六七。八九十甲乙丙";
    const pages = paginate(content, 10);
    expect(pages[0]).toBe("一二三四五六七。");
    expect(pages[1]).toBe("八九十甲乙丙");
  });

  it("keeps closing quotation mark attached when splitting CJK sentences", () => {
    // limit 10: search window is [7, 10). Index 7 is "。", index 8 is "”".
    const content = "一二三四五六七。”九十甲乙丙";
    const pages = paginate(content, 10);
    expect(pages[0]).toBe("一二三四五六七。”");
    expect(pages[1]).toBe("九十甲乙丙");
  });

  it("ignores early ASCII spaces (<50%) and splits on CJK newline or punctuation", () => {
    // Space at index 3 is well before 50% of limit 20; newline at index 16 is in last 30%.
    const content = "第一章 开始正文内容继续往后写啊\n第二章继续写下去。";
    const pages = paginate(content, 20);
    expect(pages[0]).toBe("第一章 开始正文内容继续往后写啊");
    expect(pages[1]).toBe("第二章继续写下去。");
  });

  it("does not split at a very early space when no CJK break exists", () => {
    const content = `第一章 开始\n\n${"字".repeat(900)}`;
    const pages = paginate(content, 800);
    expect(pages[0]).toHaveLength(800);
    expect(pages[1]?.length).toBeGreaterThan(100);
  });
});

describe("paginateWithOffsets", () => {
  it("returns exact empty slice for empty content", () => {
    expect(paginateWithOffsets("", 100)).toEqual([
      { text: "", startOffset: 0, endOffset: 0 },
    ]);
  });

  it("returns start and end offsets matching the source content", () => {
    const content = "hello world foo bar baz";
    const slices = paginateWithOffsets(content, 12);
    expect(slices.length).toBeGreaterThan(1);
    for (const slice of slices) {
      expect(content.slice(slice.startOffset, slice.endOffset)).toBe(
        slice.text,
      );
    }
    expect(slices[0]).toEqual({
      text: "hello world",
      startOffset: 0,
      endOffset: 11,
    });
    expect(slices[1]?.startOffset).toBe(12);
  });

  it("preserves accurate offsets for multi-page CJK content with newlines", () => {
    const content = "一二三四五六七。\n八九十甲乙丙丁。\n戊己庚辛壬癸子丑。";
    const slices = paginateWithOffsets(content, 10);
    expect(slices.length).toBeGreaterThanOrEqual(2);
    for (const slice of slices) {
      expect(content.slice(slice.startOffset, slice.endOffset)).toBe(
        slice.text,
      );
    }
  });
});
