import { describe, expect, it } from "vitest";
import {
  extractToc,
  findChapterForOffset,
  findPageForOffset,
  paginate,
  paginateWithOffsets,
} from "../lib/paginate";

describe("paginateWithOffsets & paginate", () => {
  it("handles empty and short text", () => {
    expect(paginateWithOffsets("", 100)).toEqual([
      { text: "", startOffset: 0, endOffset: 0 },
    ]);
    expect(paginate("短文本", 50)).toEqual(["短文本"]);
    expect(paginateWithOffsets("hello", 50)).toEqual([
      { text: "hello", startOffset: 0, endOffset: 5 },
    ]);
  });

  it("splits ASCII text cleanly at word boundaries", () => {
    const text = "alpha beta gamma delta epsilon zeta eta theta";
    const slices = paginateWithOffsets(text, 18);
    expect(slices.length).toBeGreaterThan(1);
    for (const slice of slices) {
      expect(text.slice(slice.startOffset, slice.endOffset)).toBe(slice.text);
      expect(slice.text.length).toBeLessThanOrEqual(18);
    }
    expect(slices[0]?.text).toBe("alpha beta gamma");
  });

  it("prefers CJK sentence punctuation in the trailing 30% of the slice", () => {
    const text = "春眠不觉晓，处处闻啼鸟。夜来风雨声，花落知多少。白日依山尽，黄河入海流。";
    const slices = paginateWithOffsets(text, 15);
    expect(slices[0]?.text).toBe("春眠不觉晓，处处闻啼鸟。");
    expect(slices[1]?.text).toBe("夜来风雨声，花落知多少。");
    for (const slice of slices) {
      expect(text.slice(slice.startOffset, slice.endOffset)).toBe(slice.text);
    }
  });

  it("maps offsets accurately to pages and chapters", () => {
    const text = "第一章 启程\n这是第一段内容。这是第二段内容。\n第二章 归途\n风烟俱净。";
    const pages = paginateWithOffsets(text, 20);
    const toc = extractToc(text);
    const chapter2 = toc.find((t) => t.title.includes("第二章"));
    expect(chapter2).toBeDefined();
    const targetPage = findPageForOffset(pages, chapter2!.char_offset);
    expect(targetPage).toBeGreaterThan(0);
    expect(findChapterForOffset(toc, chapter2!.char_offset + 2)).toBe("第二章 归途");
  });

  it("pulls trailing orphaned Chinese chapter headings onto the next page", () => {
    const text = "这是一段正文内容用于填充页面。\n第二章 归途\n山高月小，水落石出。";
    // Slice of 22 chars lands right after "第二章 归途" with preceding body text.
    const pages = paginateWithOffsets(text, 22);
    expect(pages[0]?.text).toBe("这是一段正文内容用于填充页面。");
    expect(pages[1]?.text.startsWith("第二章 归途")).toBe(true);
    for (const slice of pages) {
      expect(text.slice(slice.startOffset, slice.endOffset)).toBe(slice.text);
    }

    const standalone = "甲乙丙丁戊己庚辛壬癸甲乙丙。\n后记\n感谢每一位读者陪伴。";
    const standalonePages = paginateWithOffsets(standalone, 17);
    expect(standalonePages[0]?.text).toBe("甲乙丙丁戊己庚辛壬癸甲乙丙。");
    expect(standalonePages[1]?.text.startsWith("后记")).toBe(true);
    for (const slice of standalonePages) {
      expect(standalone.slice(slice.startOffset, slice.endOffset)).toBe(slice.text);
    }
  });

  it("pulls consecutive volume and chapter headings together", () => {
    const text = "前文收束于黄昏。\n第一卷 山川\n第一章 启程\n清晨出发。";
    const pages = paginateWithOffsets(text, 24);
    expect(pages[0]?.text).toBe("前文收束于黄昏。");
    expect(pages[1]?.text.startsWith("第一卷 山川\n第一章 启程")).toBe(true);
    for (const slice of pages) {
      expect(text.slice(slice.startOffset, slice.endOffset)).toBe(slice.text);
    }
  });

  it("pulls trailing orphaned English chapter headings onto the next page", () => {
    const text = "Evening fell softly.\nChapter 2 The Return\nThe harbor lamps flickered on.";
    const pages = paginateWithOffsets(text, 41);
    expect(pages[0]?.text).toBe("Evening fell softly.");
    expect(pages[1]?.text.startsWith("Chapter 2 The Return")).toBe(true);
    for (const slice of pages) {
      expect(text.slice(slice.startOffset, slice.endOffset)).toBe(slice.text);
    }

    const prologueText = "这是序言之前的正文收尾处。\nPrologue\nLong before the storm arrived.";
    const prologuePages = paginateWithOffsets(prologueText, 23);
    expect(prologuePages[0]?.text).toBe("这是序言之前的正文收尾处。");
    expect(prologuePages[1]?.text.startsWith("Prologue")).toBe(true);
    for (const slice of prologuePages) {
      expect(prologueText.slice(slice.startOffset, slice.endOffset)).toBe(slice.text);
    }

    const prologueSplit = "Once upon a time.\nPrologue: Dawn\nLong before the storm arrived.";
    const prologueSplitPages = paginateWithOffsets(prologueSplit, 32);
    expect(prologueSplitPages[0]?.text).toBe("Once upon a time.");
    expect(prologueSplitPages[1]?.text.startsWith("Prologue: Dawn")).toBe(true);
    for (const slice of prologueSplitPages) {
      expect(prologueSplit.slice(slice.startOffset, slice.endOffset)).toBe(slice.text);
    }
  });

  it("keeps a heading on the page when there is no preceding body text or when line exceeds 40 chars", () => {
    const onlyHeadingFirst = "第一章 启程\n这是很长很长的一段正文内容用来触发分页操作。";
    const headingFirstPages = paginateWithOffsets(onlyHeadingFirst, 14);
    expect(headingFirstPages[0]?.text.startsWith("第一章 启程")).toBe(true);

    const longLine =
      "正文结尾。\nChapter 1 This sentence is intentionally much longer than forty characters in total.\nNext line.";
    const longPages = paginateWithOffsets(longLine, 26);
    expect(longPages[0]?.text).toContain("Chapter 1");
    for (const slice of longPages) {
      expect(longLine.slice(slice.startOffset, slice.endOffset)).toBe(slice.text);
    }
  });
});

describe("extractToc", () => {
  it("extracts rich CJK and English headings, deduplicates near-duplicates, and normalizes levels", () => {
    const sample = [
      "序言",
      "写于冬夜。",
      "第一卷 山川",
      "第一章 初遇",
      "内容若干。",
      "一、青石板路",
      "一、这是一个很长的句子并且以句号结尾所以不应该被识别为目录标题。",
      "Chapter 1 The Beginning",
      "Some English text here.",
      "尾声",
    ].join("\n");

    const toc = extractToc(sample, ["第一章 初遇", "未知标题"]);
    const titles = toc.map((item) => item.title);
    expect(titles).toContain("序言");
    expect(titles).toContain("第一卷 山川");
    expect(titles).toContain("第一章 初遇");
    expect(titles).toContain("一、青石板路");
    expect(titles).toContain("Chapter 1 The Beginning");
    expect(titles).toContain("尾声");
    expect(titles.filter((t) => t === "第一章 初遇")).toHaveLength(1);
    expect(titles.some((t) => t.endsWith("。"))).toBe(false);
    expect(Math.min(...toc.map((t) => t.level ?? 1))).toBe(1);
  });

  it("returns empty array for empty text", () => {
    expect(extractToc("")).toEqual([]);
  });
});
