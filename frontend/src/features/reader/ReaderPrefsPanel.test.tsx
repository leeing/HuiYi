import type { ReaderPrefs } from "@/lib/readerPrefs";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ReaderPrefsPanel from "./ReaderPrefsPanel";

function makePrefs(overrides?: Partial<ReaderPrefs>): ReaderPrefs {
  return {
    fontSize: 18,
    theme: "light",
    lineHeight: 1.8,
    fontFamily: "serif",
    ...overrides,
  };
}

describe("ReaderPrefsPanel", () => {
  it("renders current font size", () => {
    render(
      <ReaderPrefsPanel
        prefs={makePrefs({ fontSize: 20 })}
        onPrefsChange={vi.fn()}
      />,
    );
    expect(screen.getByText("20")).toBeInTheDocument();
  });

  it("calls onPrefsChange with increased fontSize when + clicked", async () => {
    const onPrefsChange = vi.fn();
    render(
      <ReaderPrefsPanel
        prefs={makePrefs({ fontSize: 18 })}
        onPrefsChange={onPrefsChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /增大字号/ }));
    expect(onPrefsChange).toHaveBeenCalledWith({
      fontSize: 20,
      theme: "light",
      lineHeight: 1.8,
      fontFamily: "serif",
    });
  });

  it("calls onPrefsChange with decreased fontSize when − clicked", async () => {
    const onPrefsChange = vi.fn();
    render(
      <ReaderPrefsPanel
        prefs={makePrefs({ fontSize: 18 })}
        onPrefsChange={onPrefsChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /减小字号/ }));
    expect(onPrefsChange).toHaveBeenCalledWith({
      fontSize: 16,
      theme: "light",
      lineHeight: 1.8,
      fontFamily: "serif",
    });
  });

  it("does not increase fontSize beyond 24 (or 32)", async () => {
    const onPrefsChange = vi.fn();
    render(
      <ReaderPrefsPanel
        prefs={makePrefs({ fontSize: 24 })}
        onPrefsChange={onPrefsChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /增大字号/ }));
    expect(onPrefsChange).not.toHaveBeenCalled();
  });

  it("does not decrease fontSize below 14 (or 12)", async () => {
    const onPrefsChange = vi.fn();
    render(
      <ReaderPrefsPanel
        prefs={makePrefs({ fontSize: 14 })}
        onPrefsChange={onPrefsChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /减小字号/ }));
    expect(onPrefsChange).not.toHaveBeenCalled();
  });

  it("calls onPrefsChange with new theme when theme button clicked", async () => {
    const onPrefsChange = vi.fn();
    render(
      <ReaderPrefsPanel
        prefs={makePrefs({ theme: "light" })}
        onPrefsChange={onPrefsChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /深色/ }));
    expect(onPrefsChange).toHaveBeenCalledWith({
      fontSize: 18,
      theme: "dark",
      lineHeight: 1.8,
      fontFamily: "serif",
    });

    await userEvent.click(screen.getByRole("button", { name: /护眼/ }));
    expect(onPrefsChange).toHaveBeenCalledWith({
      fontSize: 18,
      theme: "eyecare",
      lineHeight: 1.8,
      fontFamily: "serif",
    });

    await userEvent.click(screen.getByRole("button", { name: /宣纸/ }));
    expect(onPrefsChange).toHaveBeenCalledWith({
      fontSize: 18,
      theme: "sepia",
      lineHeight: 1.8,
      fontFamily: "serif",
    });
  });

  it("updates lineHeight via slider", () => {
    const onPrefsChange = vi.fn();
    render(
      <ReaderPrefsPanel
        prefs={makePrefs({ lineHeight: 1.8 })}
        onPrefsChange={onPrefsChange}
      />,
    );
    const slider = screen.getByRole("slider", { name: "行距" });
    fireEvent.change(slider, { target: { value: "2.1" } });
    expect(onPrefsChange).toHaveBeenCalledWith(makePrefs({ lineHeight: 2.1 }));
  });

  it("toggles fontFamily between serif and sans", async () => {
    const onPrefsChange = vi.fn();
    render(
      <ReaderPrefsPanel
        prefs={makePrefs({ fontFamily: "serif" })}
        onPrefsChange={onPrefsChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "黑体/无衬线" }));
    expect(onPrefsChange).toHaveBeenCalledWith(
      makePrefs({ fontFamily: "sans" }),
    );
  });
});
