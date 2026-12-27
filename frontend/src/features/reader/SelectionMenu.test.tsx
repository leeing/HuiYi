import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import SelectionMenu from "./SelectionMenu";

describe("SelectionMenu", () => {
  it("is not visible when selectedText is empty", () => {
    render(
      <SelectionMenu
        selectedText=""
        position={{ x: 0, y: 0 }}
        onAiAssist={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("shows the AI assist button when selectedText is non-empty", () => {
    render(
      <SelectionMenu
        selectedText="一些文字"
        position={{ x: 100, y: 200 }}
        onAiAssist={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /AI 解读/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "复制" })).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: "写笔记" }),
    ).toBeInTheDocument();
  });

  it("calls onClose when close button is clicked", async () => {
    const onClose = vi.fn();
    render(
      <SelectionMenu
        selectedText="一些文字"
        position={{ x: 0, y: 0 }}
        onAiAssist={vi.fn()}
        onClose={onClose}
      />,
    );
    await userEvent.click(screen.getByRole("menuitem", { name: /关闭菜单/ }));
    expect(onClose).toHaveBeenCalled();
  });

  it("calls onAiAssist with selectedText when AI button is clicked", async () => {
    const onAiAssist = vi.fn();
    render(
      <SelectionMenu
        selectedText="选中的内容"
        position={{ x: 0, y: 0 }}
        onAiAssist={onAiAssist}
        onClose={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("menuitem", { name: /AI 解读/ }));
    expect(onAiAssist).toHaveBeenCalledWith("选中的内容");
  });

  it("calls onHighlight, onAddNote, and onCopy callbacks", async () => {
    const onHighlight = vi.fn();
    const onAddNote = vi.fn();
    const onCopy = vi.fn();
    render(
      <SelectionMenu
        selectedText="经典名句"
        position={{ x: 50, y: 100 }}
        onAiAssist={vi.fn()}
        onHighlight={onHighlight}
        onAddNote={onAddNote}
        onCopy={onCopy}
        onClose={vi.fn()}
      />,
    );

    await userEvent.click(screen.getByRole("menuitem", { name: "琥珀高亮" }));
    expect(onHighlight).toHaveBeenCalledWith("经典名句", "amber");

    await userEvent.click(screen.getByRole("menuitem", { name: "青黛高亮" }));
    expect(onHighlight).toHaveBeenCalledWith("经典名句", "sage");

    await userEvent.click(screen.getByRole("menuitem", { name: "朱砂高亮" }));
    expect(onHighlight).toHaveBeenCalledWith("经典名句", "rose");

    await userEvent.click(screen.getByRole("menuitem", { name: "靛蓝高亮" }));
    expect(onHighlight).toHaveBeenCalledWith("经典名句", "indigo");

    await userEvent.click(screen.getByRole("menuitem", { name: "写笔记" }));
    expect(onAddNote).toHaveBeenCalledWith("经典名句");

    await userEvent.click(screen.getByRole("menuitem", { name: "复制" }));
    expect(onCopy).toHaveBeenCalledWith("经典名句");
  });
});
