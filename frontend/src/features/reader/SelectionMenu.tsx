import type { HighlightColor } from "@/api/types";

interface Position {
  x: number;
  y: number;
}

interface HighlightColorOption {
  color: HighlightColor;
  label: string;
  swatch: string;
}

const HIGHLIGHT_COLOR_OPTIONS: readonly HighlightColorOption[] = [
  { color: "amber", label: "琥珀高亮", swatch: "#D9A441" },
  { color: "sage", label: "青黛高亮", swatch: "#689170" },
  { color: "rose", label: "朱砂高亮", swatch: "#C46B6B" },
  { color: "indigo", label: "靛蓝高亮", swatch: "#5C74A1" },
];

interface SelectionMenuProps {
  selectedText: string;
  position: Position;
  onAiAssist: (text: string) => void;
  onClose: () => void;
  onHighlight?: (text: string, color: HighlightColor) => void;
  onAddNote?: (text: string) => void;
  onCopy?: (text: string) => void;
}

export default function SelectionMenu({
  selectedText,
  position,
  onAiAssist,
  onClose,
  onHighlight,
  onAddNote,
  onCopy,
}: SelectionMenuProps) {
  if (!selectedText) return null;

  const viewportWidth =
    typeof window === "undefined" ? 1024 : window.innerWidth;
  const clampedLeft = Math.max(8, Math.min(position.x, viewportWidth - 360));
  const clampedTop = Math.max(8, position.y);

  function handleCopy() {
    if (onCopy) {
      onCopy(selectedText);
      return;
    }
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(selectedText).catch(() => {
        // Ignore clipboard permission errors in fallback path
      });
    }
    onClose();
  }

  return (
    <menu
      role="menu"
      aria-label="文字操作菜单"
      style={{ position: "fixed", top: clampedTop, left: clampedLeft }}
      className="z-50 flex list-none items-center gap-1 rounded-full border border-white/10 bg-[#2C2C2C] px-2.5 py-1.5 text-white shadow-xl"
    >
      <li>
        <button
          type="button"
          role="menuitem"
          aria-label="复制"
          onClick={handleCopy}
          className="rounded-full px-2.5 py-1 text-xs font-medium text-white/90 transition hover:bg-white/15 hover:text-white"
        >
          复制
        </button>
      </li>

      <li
        role="presentation"
        aria-hidden="true"
        className="mx-0.5 h-3.5 w-px bg-white/20"
      />

      {HIGHLIGHT_COLOR_OPTIONS.map((option) => (
        <li key={option.color}>
          <button
            type="button"
            role="menuitem"
            aria-label={option.label}
            title={option.label}
            onClick={() => onHighlight?.(selectedText, option.color)}
            className="flex h-6 w-6 items-center justify-center rounded-full transition hover:bg-white/15"
          >
            <span
              aria-hidden="true"
              className="block h-3.5 w-3.5 rounded-full ring-1 ring-white/40 transition hover:scale-110"
              style={{ backgroundColor: option.swatch }}
            />
          </button>
        </li>
      ))}

      <li
        role="presentation"
        aria-hidden="true"
        className="mx-0.5 h-3.5 w-px bg-white/20"
      />

      <li>
        <button
          type="button"
          role="menuitem"
          aria-label="写笔记"
          onClick={() => onAddNote?.(selectedText)}
          className="rounded-full px-2.5 py-1 text-xs font-medium text-white/90 transition hover:bg-white/15 hover:text-white"
        >
          写笔记
        </button>
      </li>

      <li
        role="presentation"
        aria-hidden="true"
        className="mx-0.5 h-3.5 w-px bg-white/20"
      />

      <li>
        <button
          type="button"
          role="menuitem"
          aria-label="AI 解读"
          onClick={() => onAiAssist(selectedText)}
          className="rounded-full px-3 py-1 text-xs font-medium text-[#F5D6D6] transition hover:bg-[#A64D4D] hover:text-white"
        >
          ✨ AI 解读
        </button>
      </li>

      <li>
        <button
          type="button"
          role="menuitem"
          aria-label="关闭菜单"
          onClick={onClose}
          className="flex h-6 w-6 items-center justify-center rounded-full text-sm text-white/60 transition hover:bg-white/15 hover:text-white"
        >
          ×
        </button>
      </li>
    </menu>
  );
}
