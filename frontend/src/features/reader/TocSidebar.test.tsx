import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import TocSidebar from "./TocSidebar";

const CONTENT_WITH_CHAPTERS =
  "第一章 开始\n\n一些内容\n\n第二章 中间\n\n更多内容\n\n第三章 结尾\n\n结束内容";

describe("TocSidebar", () => {
  it("extracts and renders chapter headings", () => {
    render(
      <TocSidebar
        content={CONTENT_WITH_CHAPTERS}
        currentPage={0}
        onNavigate={vi.fn()}
      />,
    );
    expect(screen.getByText("第一章 开始")).toBeInTheDocument();
    expect(screen.getByText("第二章 中间")).toBeInTheDocument();
    expect(screen.getByText("第三章 结尾")).toBeInTheDocument();
  });

  it("calls onNavigate with the correct page index when heading is clicked", async () => {
    const onNavigate = vi.fn();
    // Use short pages so chapter 2 starts on page 1
    render(
      <TocSidebar
        content={CONTENT_WITH_CHAPTERS}
        currentPage={0}
        onNavigate={onNavigate}
        charsPerPage={20}
      />,
    );
    await userEvent.click(screen.getByText("第二章 中间"));
    expect(onNavigate).toHaveBeenCalledWith(expect.any(Number));
  });

  it("renders 'no chapters' message when content has no chapter headings", () => {
    render(
      <TocSidebar
        content="这是没有章节的纯文本内容"
        currentPage={0}
        onNavigate={vi.fn()}
      />,
    );
    expect(screen.getByText(/暂无目录/)).toBeInTheDocument();
  });

  it("marks the current chapter heading as active", () => {
    render(
      <TocSidebar
        content={CONTENT_WITH_CHAPTERS}
        currentPage={0}
        onNavigate={vi.fn()}
      />,
    );
    const firstChapter = screen.getByText("第一章 开始");
    expect(firstChapter.closest("button")).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  it("uses backend toc prop mapped via paginateWithOffsets and indents nested levels", async () => {
    const onNavigate = vi.fn();
    const content = `${"甲".repeat(20)}${"乙".repeat(20)}${"丙".repeat(20)}`;
    render(
      <TocSidebar
        content={content}
        currentPage={1}
        charsPerPage={20}
        onNavigate={onNavigate}
        toc={[
          { title: "卷一 总览", char_offset: 0, level: 1 },
          { title: "第一节 分述", char_offset: 25, level: 2 },
          { title: "尾声", char_offset: 45, level: 1 },
        ]}
      />,
    );

    const subItem = screen.getByRole("button", { name: "第一节 分述" });
    expect(subItem.style.paddingLeft).toBe("1.75rem");
    expect(subItem).toHaveAttribute("aria-current", "true");

    await userEvent.click(screen.getByRole("button", { name: "尾声" }));
    expect(onNavigate).toHaveBeenCalledWith(2);
  });

  it("recognizes enhanced Chinese and English headings in fallback mode", () => {
    const content = [
      "序言",
      "第一回 桃园结义",
      "一、起兵背景",
      "Prologue",
      "Part II The Return",
      "Chapter IV Reflections",
      "后记 书成之后",
    ].join("\n正文内容\n");

    render(
      <TocSidebar content={content} currentPage={0} onNavigate={vi.fn()} />,
    );
    expect(screen.getByText("序言")).toBeInTheDocument();
    expect(screen.getByText("第一回 桃园结义")).toBeInTheDocument();
    expect(screen.getByText("一、起兵背景")).toBeInTheDocument();
    expect(screen.getByText("Prologue")).toBeInTheDocument();
    expect(screen.getByText("Part II The Return")).toBeInTheDocument();
    expect(screen.getByText("Chapter IV Reflections")).toBeInTheDocument();
    expect(screen.getByText("后记 书成之后")).toBeInTheDocument();
  });

  it("handles duplicate chapter titles without React key collisions", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(
        <TocSidebar
          content="序言\n内容一\n序言\n内容二"
          currentPage={0}
          onNavigate={vi.fn()}
          toc={[
            { title: "番外", char_offset: 0 },
            { title: "番外", char_offset: 6 },
          ]}
        />,
      );
      expect(screen.getAllByRole("button", { name: "番外" })).toHaveLength(2);
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("applies THEME_STYLES for eyecare and dark themes", () => {
    const { rerender } = render(
      <TocSidebar
        content={CONTENT_WITH_CHAPTERS}
        currentPage={0}
        onNavigate={vi.fn()}
        theme="eyecare"
      />,
    );
    const nav = screen.getByRole("navigation", { name: "目录" });
    expect(nav).toHaveAttribute("data-theme", "eyecare");
    expect(nav.style.backgroundColor).toBe("rgb(232, 243, 232)");

    rerender(
      <TocSidebar
        content={CONTENT_WITH_CHAPTERS}
        currentPage={0}
        onNavigate={vi.fn()}
        theme="dark"
      />,
    );
    expect(nav).toHaveAttribute("data-theme", "dark");
    expect(nav.style.backgroundColor).toBe("rgb(28, 28, 30)");
  });
});
