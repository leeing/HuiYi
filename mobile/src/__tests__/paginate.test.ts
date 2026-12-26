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
