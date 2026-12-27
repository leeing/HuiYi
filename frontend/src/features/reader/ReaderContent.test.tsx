import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ReaderContent from "./ReaderContent";

const CONTENT = `第一章 开始\n\n${"字".repeat(900)}\n\n第二章 中间\n\n${"字".repeat(900)}`;

describe("ReaderContent", () => {
  it("renders the current page text", () => {
    render(
      <ReaderContent
        content="这是第一页内容"
        currentPage={0}
        fontSize={18}
        onPageChange={vi.fn()}
        onSelectionChange={vi.fn()}
        charsPerPage={100}
      />,
    );
    expect(screen.getByText("这是第一页内容")).toBeInTheDocument();
  });

  it("shows page number indicator", () => {
    render(
      <ReaderContent
        content={CONTENT}
        currentPage={0}
        fontSize={18}
        onPageChange={vi.fn()}
        onSelectionChange={vi.fn()}
        charsPerPage={800}
      />,
    );
    // Should show "1 / N" style indicator
    expect(screen.getByText(/1\s*\/\s*\d+/)).toBeInTheDocument();
  });

  it("calls onPageChange with next page when 下一页 is clicked", async () => {
    const onPageChange = vi.fn();
    render(
      <ReaderContent
        content={CONTENT}
        currentPage={0}
        fontSize={18}
        onPageChange={onPageChange}
        onSelectionChange={vi.fn()}
        charsPerPage={800}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /下一页/ }));
    expect(onPageChange).toHaveBeenCalledWith(1);
  });

  it("calls onPageChange with previous page when 上一页 is clicked", async () => {
    const onPageChange = vi.fn();
    render(
      <ReaderContent
        content={CONTENT}
        currentPage={1}
        fontSize={18}
        onPageChange={onPageChange}
        onSelectionChange={vi.fn()}
        charsPerPage={800}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /上一页/ }));
    expect(onPageChange).toHaveBeenCalledWith(0);
  });

  it("上一页 button is disabled on the first page", () => {
    render(
      <ReaderContent
        content={CONTENT}
        currentPage={0}
        fontSize={18}
        onPageChange={vi.fn()}
        onSelectionChange={vi.fn()}
        charsPerPage={800}
      />,
    );
    expect(screen.getByRole("button", { name: /上一页/ })).toBeDisabled();
  });

  it("下一页 button is disabled on the last page", () => {
    const shortContent = "一".repeat(10);
    render(
      <ReaderContent
        content={shortContent}
        currentPage={0}
        fontSize={18}
        onPageChange={vi.fn()}
        onSelectionChange={vi.fn()}
        charsPerPage={800}
      />,
    );
    expect(screen.getByRole("button", { name: /下一页/ })).toBeDisabled();
  });

  it("supports keyboard page navigation and ignores inputs and modifier keys", () => {
    const onPageChange = vi.fn();
    render(
      <div>
        <input aria-label="备注" />
        <ReaderContent
          content={CONTENT}
          currentPage={1}
          fontSize={18}
          onPageChange={onPageChange}
          onSelectionChange={vi.fn()}
          charsPerPage={800}
        />
      </div>,
    );

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(onPageChange).toHaveBeenLastCalledWith(2);

    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(onPageChange).toHaveBeenLastCalledWith(2);

    fireEvent.keyDown(window, { key: " " });
    expect(onPageChange).toHaveBeenLastCalledWith(2);

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(onPageChange).toHaveBeenLastCalledWith(0);

    fireEvent.keyDown(window, { key: "ArrowUp" });
    expect(onPageChange).toHaveBeenLastCalledWith(0);

    onPageChange.mockClear();
    fireEvent.keyDown(window, { key: "ArrowRight", ctrlKey: true });
    fireEvent.keyDown(screen.getByLabelText("备注"), { key: "ArrowRight" });
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it("supports horizontal touch swipe navigation", () => {
    const onPageChange = vi.fn();
    render(
      <ReaderContent
        content={CONTENT}
        currentPage={1}
        fontSize={18}
        onPageChange={onPageChange}
        onSelectionChange={vi.fn()}
        charsPerPage={800}
      />,
    );
    const area = screen.getByTestId("reader-text-area");

    fireEvent.touchStart(area, { touches: [{ clientX: 200, clientY: 100 }] });
    fireEvent.touchEnd(area, {
      changedTouches: [{ clientX: 120, clientY: 110 }],
    });
    expect(onPageChange).toHaveBeenLastCalledWith(2);

    fireEvent.touchStart(area, { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchEnd(area, {
      changedTouches: [{ clientX: 180, clientY: 105 }],
    });
    expect(onPageChange).toHaveBeenLastCalledWith(0);

    // Mostly vertical swipe is ignored
    onPageChange.mockClear();
    fireEvent.touchStart(area, { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchEnd(area, {
      changedTouches: [{ clientX: 160, clientY: 200 }],
    });
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it("supports edge clicks when no text is selected", () => {
    const onPageChange = vi.fn();
    render(
      <ReaderContent
        content={CONTENT}
        currentPage={1}
        fontSize={18}
        onPageChange={onPageChange}
        onSelectionChange={vi.fn()}
        charsPerPage={800}
      />,
    );
    const area = screen.getByTestId("reader-text-area");
    vi.spyOn(area, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      right: 1000,
      bottom: 600,
      width: 1000,
      height: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    fireEvent.click(area, { clientX: 100, clientY: 100 });
    expect(onPageChange).toHaveBeenLastCalledWith(0);

    fireEvent.click(area, { clientX: 900, clientY: 100 });
    expect(onPageChange).toHaveBeenLastCalledWith(2);

    // Center click does not turn page
    onPageChange.mockClear();
    fireEvent.click(area, { clientX: 500, clientY: 100 });
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it("renders inline highlights with note dot and triggers onHighlightClick", async () => {
    const onHighlightClick = vi.fn();
    const onPageChange = vi.fn();
    render(
      <ReaderContent
        content="道可道，非常道。名可名，非常名。"
        currentPage={0}
        fontSize={18}
        onPageChange={onPageChange}
        onSelectionChange={vi.fn()}
        highlights={[
          {
            id: "hl-1",
            selected_text: "道可道，非常道",
            note: "开篇总纲",
            color: "sage",
            page_index: 0,
          },
          {
            id: "hl-2",
            selected_text: "名可名",
            color: "rose",
            page_index: 0,
          },
          {
            id: "hl-other",
            selected_text: "非常名",
            color: "indigo",
            page_index: 1,
          },
        ]}
        onHighlightClick={onHighlightClick}
      />,
    );

    const notedHighlight = screen.getByText("道可道，非常道");
    expect(notedHighlight.tagName).toBe("MARK");
    expect(screen.getByTestId("highlight-note-dot-hl-1")).toBeInTheDocument();
    expect(
      screen.queryByTestId("highlight-note-dot-hl-2"),
    ).not.toBeInTheDocument();
    expect(
      document.querySelector('[data-highlight-id="hl-other"]'),
    ).not.toBeInTheDocument();

    await userEvent.click(notedHighlight);
    expect(onHighlightClick).toHaveBeenCalledWith("hl-1");
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it("renders case-insensitive searchQuery matches", () => {
    render(
      <ReaderContent
        content="Hello world, HELLO reader."
        currentPage={0}
        fontSize={18}
        onPageChange={vi.fn()}
        onSelectionChange={vi.fn()}
        searchQuery="hello"
      />,
    );
    const matches = document.querySelectorAll('[data-search-match="true"]');
    expect(matches).toHaveLength(2);
    expect(matches[0]?.textContent).toBe("Hello");
    expect(matches[1]?.textContent).toBe("HELLO");
  });

  it("applies dark theme, lineHeight, and fontFamily styles", () => {
    const { container } = render(
      <ReaderContent
        content="夜读静心"
        currentPage={0}
        fontSize={20}
        lineHeight={2.1}
        fontFamily="sans"
        theme="dark"
        onPageChange={vi.fn()}
        onSelectionChange={vi.fn()}
      />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveAttribute("data-theme", "dark");
    expect(root.style.backgroundColor).toBe("rgb(28, 28, 30)");
    expect(root.style.color).toBe("rgb(229, 229, 224)");

    const area = screen.getByTestId("reader-text-area");
    expect(area.style.lineHeight).toBe("2.1");
    expect(area.style.fontFamily).toContain("Noto Sans SC");
  });
});
