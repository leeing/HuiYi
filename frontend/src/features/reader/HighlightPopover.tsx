import type { HighlightColor } from "@/api/types";
import { THEME_STYLES } from "@/lib/readerPrefs";
import type { ReaderTheme } from "@/lib/readerPrefs";
import { useEffect, useState } from "react";

interface ColorOption {
  color: HighlightColor;
  label: string;
  swatch: string;
}

const COLOR_OPTIONS: readonly ColorOption[] = [
  { color: "amber", label: "琥珀", swatch: "#D9A441" },
  { color: "sage", label: "青黛", swatch: "#689170" },
  { color: "rose", label: "朱砂", swatch: "#C46B6B" },
  { color: "indigo", label: "靛蓝", swatch: "#5C74A1" },
];

function getSwatchColor(color: HighlightColor): string {
  return (
    COLOR_OPTIONS.find((item) => item.color === color)?.swatch ?? "#D9A441"
  );
}

export interface HighlightPopoverProps {
  mode: "create" | "edit";
  selectedText: string;
  initialNote?: string;
  initialColor?: HighlightColor;
  theme?: ReaderTheme;
  isSaving?: boolean;
  onSave: (note: string, color: HighlightColor) => void;
  onDelete?: () => void;
  onAskAi?: (text: string) => void;
  onCancel: () => void;
}

export default function HighlightPopover({
  mode,
  selectedText,
  initialNote = "",
  initialColor = "amber",
  theme = "light",
  isSaving = false,
  onSave,
  onDelete,
  onAskAi,
  onCancel,
}: HighlightPopoverProps) {
  const [note, setNote] = useState(initialNote);
  const [color, setColor] = useState<HighlightColor>(initialColor);
  const palette = THEME_STYLES[theme];

  useEffect(() => {
    setNote(initialNote);
    setColor(initialColor);
  }, [initialNote, initialColor]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCancel();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onCancel]);

  const title = mode === "create" ? "添加划线笔记" : "编辑划线笔记";
  const activeSwatch = getSwatchColor(color);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        tabIndex={-1}
        aria-label="关闭笔记弹窗"
        onClick={onCancel}
        className="fixed inset-0 h-full w-full cursor-default bg-black/35 backdrop-blur-[1px]"
      />
      <dialog
        open
        aria-labelledby="highlight-popover-title"
        data-theme={theme}
        className="relative z-10 m-0 w-full max-w-md rounded-2xl border p-5 shadow-2xl transition-colors"
        style={{
          backgroundColor: palette.pageBg,
          borderColor: palette.border,
          color: palette.text,
        }}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2
            id="highlight-popover-title"
            className="text-sm font-semibold"
            style={{ color: palette.text }}
          >
            {title}
          </h2>
          <button
            type="button"
            aria-label="关闭笔记编辑"
            onClick={onCancel}
            className="rounded-md px-1.5 py-0.5 text-sm transition hover:opacity-80"
            style={{ color: palette.mutedText }}
          >
            ✕
          </button>
        </div>

        <blockquote
          className="mb-4 max-h-28 overflow-y-auto rounded-r-lg border-l-4 px-3 py-2 text-sm leading-relaxed"
          style={{
            backgroundColor: palette.surfaceBg,
            borderLeftColor: activeSwatch,
            color: palette.text,
          }}
        >
          {selectedText}
        </blockquote>

        <div className="mb-4 flex items-center gap-2.5">
          <span className="text-xs" style={{ color: palette.mutedText }}>
            标记颜色
          </span>
          <div className="flex items-center gap-2">
            {COLOR_OPTIONS.map((option) => {
              const selected = option.color === color;
              return (
                <button
                  key={option.color}
                  type="button"
                  aria-label={option.label}
                  aria-pressed={selected}
                  onClick={() => setColor(option.color)}
                  className="flex h-7 w-7 items-center justify-center rounded-full border transition hover:scale-105"
                  style={{
                    borderColor: selected ? option.swatch : palette.border,
                    backgroundColor: selected
                      ? palette.surfaceBg
                      : "transparent",
                    boxShadow: selected
                      ? `0 0 0 1.5px ${option.swatch}`
                      : undefined,
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 rounded-full"
                    style={{ backgroundColor: option.swatch }}
                  />
                </button>
              );
            })}
          </div>
        </div>

        <div className="mb-4">
          <label
            htmlFor="highlight-note-textarea"
            className="mb-1.5 block text-xs font-medium"
            style={{ color: palette.mutedText }}
          >
            我的想法
          </label>
          <textarea
            id="highlight-note-textarea"
            rows={4}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="写下此刻的感悟或批注…"
            className="w-full resize-none rounded-xl border px-3 py-2 text-sm leading-relaxed focus:outline-none focus:ring-2"
            style={{
              backgroundColor: palette.surfaceBg,
              borderColor: palette.border,
              color: palette.text,
            }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {mode === "edit" && onDelete && (
              <button
                type="button"
                onClick={onDelete}
                disabled={isSaving}
                className="rounded-lg border px-3 py-1.5 text-xs font-medium transition hover:opacity-80 disabled:opacity-40"
                style={{
                  borderColor: "rgba(166, 77, 77, 0.35)",
                  color: "#B44747",
                  backgroundColor: "transparent",
                }}
              >
                删除
              </button>
            )}
            {onAskAi && (
              <button
                type="button"
                onClick={() => onAskAi(selectedText)}
                className="rounded-lg border px-3 py-1.5 text-xs font-medium transition hover:opacity-85"
                style={{
                  borderColor: palette.border,
                  backgroundColor: palette.surfaceBg,
                  color: palette.accent,
                }}
              >
                ✨ 问会意 AI
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border px-3.5 py-1.5 text-xs font-medium transition hover:opacity-80"
              style={{
                borderColor: palette.border,
                color: palette.mutedText,
                backgroundColor: "transparent",
              }}
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => onSave(note, color)}
              disabled={isSaving}
              className="rounded-lg px-4 py-1.5 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-50"
              style={{ backgroundColor: palette.accent }}
            >
              {isSaving ? "保存中…" : "保存"}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
