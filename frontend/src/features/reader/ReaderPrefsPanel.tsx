import {
  MAX_LINE_HEIGHT,
  MIN_LINE_HEIGHT,
  READER_FONT_FAMILIES,
  READER_THEMES,
  THEME_STYLES,
  clampLineHeight,
} from "@/lib/readerPrefs";
import type {
  ReaderFontFamily,
  ReaderPrefs,
  ReaderTheme,
} from "@/lib/readerPrefs";

interface ReaderPrefsPanelProps {
  prefs: ReaderPrefs;
  onPrefsChange: (next: ReaderPrefs) => void;
}

const MIN_FONT_SIZE = 14;
const MAX_FONT_SIZE = 24;

const FONT_FAMILY_LABELS: Record<ReaderFontFamily, string> = {
  serif: "宋体/衬线",
  sans: "黑体/无衬线",
};

export default function ReaderPrefsPanel({
  prefs,
  onPrefsChange,
}: ReaderPrefsPanelProps) {
  const { fontSize, theme, lineHeight, fontFamily } = prefs;
  const palette = THEME_STYLES[theme];

  function changeFont(delta: number) {
    if (delta > 0 && fontSize >= MAX_FONT_SIZE) return;
    if (delta < 0 && fontSize <= MIN_FONT_SIZE) return;
    const next = Math.min(
      MAX_FONT_SIZE,
      Math.max(MIN_FONT_SIZE, fontSize + delta),
    );
    onPrefsChange({ ...prefs, fontSize: next });
  }

  function changeTheme(next: ReaderTheme) {
    onPrefsChange({ ...prefs, theme: next });
  }

  function changeLineHeight(rawValue: number) {
    if (Number.isNaN(rawValue)) return;
    onPrefsChange({ ...prefs, lineHeight: clampLineHeight(rawValue) });
  }

  function changeFontFamily(next: ReaderFontFamily) {
    onPrefsChange({ ...prefs, fontFamily: next });
  }

  return (
    <fieldset
      data-theme={theme}
      className="flex flex-col gap-4 rounded-xl border p-4 shadow-lg transition-colors"
      style={{
        backgroundColor: palette.pageBg,
        borderColor: palette.border,
        color: palette.text,
      }}
    >
      <legend className="sr-only">阅读设置</legend>

      {/* Font size */}
      <div className="flex items-center gap-3">
        <span className="w-10 text-sm" style={{ color: palette.mutedText }}>
          字号
        </span>
        <button
          type="button"
          aria-label="减小字号"
          onClick={() => changeFont(-2)}
          disabled={fontSize <= MIN_FONT_SIZE}
          className="flex h-8 w-8 items-center justify-center rounded-lg border transition hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-30"
          style={{
            borderColor: palette.border,
            color: palette.text,
            backgroundColor: palette.surfaceBg,
          }}
        >
          −
        </button>
        <span
          className="w-8 text-center text-sm font-medium"
          style={{ color: palette.text }}
        >
          {fontSize}
        </span>
        <button
          type="button"
          aria-label="增大字号"
          onClick={() => changeFont(2)}
          disabled={fontSize >= MAX_FONT_SIZE}
          className="flex h-8 w-8 items-center justify-center rounded-lg border transition hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-30"
          style={{
            borderColor: palette.border,
            color: palette.text,
            backgroundColor: palette.surfaceBg,
          }}
        >
          +
        </button>
        <span className="text-xs" style={{ color: palette.mutedText }}>
          {MIN_FONT_SIZE}–{MAX_FONT_SIZE}px
        </span>
      </div>

      {/* Line height */}
      <div className="flex items-center gap-3">
        <label
          htmlFor="reader-line-height"
          className="w-10 text-sm"
          style={{ color: palette.mutedText }}
        >
          行距
        </label>
        <input
          id="reader-line-height"
          type="range"
          aria-label="行距"
          min={MIN_LINE_HEIGHT}
          max={MAX_LINE_HEIGHT}
          step={0.1}
          value={lineHeight}
          onChange={(e) => changeLineHeight(Number(e.target.value))}
          className="h-1.5 w-36 cursor-pointer accent-[#A64D4D]"
        />
        <span
          className="w-8 text-center text-sm font-medium tabular-nums"
          style={{ color: palette.text }}
        >
          {lineHeight.toFixed(1)}
        </span>
      </div>

      {/* Font family */}
      <div className="flex items-center gap-2">
        <span className="w-10 text-sm" style={{ color: palette.mutedText }}>
          字体
        </span>
        {READER_FONT_FAMILIES.map((family) => {
          const active = fontFamily === family;
          return (
            <button
              key={family}
              type="button"
              aria-label={FONT_FAMILY_LABELS[family]}
              aria-pressed={active}
              onClick={() => changeFontFamily(family)}
              className="rounded-lg border px-3 py-1 text-xs transition hover:opacity-85"
              style={{
                backgroundColor: active ? palette.surfaceBg : "transparent",
                color: active ? palette.accent : palette.text,
                borderColor: active ? palette.accent : palette.border,
                fontFamily:
                  family === "serif"
                    ? '"Noto Serif SC", "Songti SC", Georgia, serif'
                    : '"Noto Sans SC", "PingFang SC", system-ui, sans-serif',
              }}
            >
              {FONT_FAMILY_LABELS[family]}
            </button>
          );
        })}
      </div>

      {/* Theme */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-10 text-sm" style={{ color: palette.mutedText }}>
          背景
        </span>
        {READER_THEMES.map((t) => {
          const optionStyle = THEME_STYLES[t];
          const active = theme === t;
          return (
            <button
              key={t}
              type="button"
              aria-label={optionStyle.label}
              aria-pressed={active}
              onClick={() => changeTheme(t)}
              className={`rounded-lg border px-3 py-1 text-xs transition hover:opacity-90 ${active ? "ring-2" : ""}`}
              style={{
                backgroundColor: optionStyle.pageBg,
                color: optionStyle.text,
                borderColor: active ? optionStyle.accent : palette.border,
                boxShadow: active
                  ? `0 0 0 2px ${optionStyle.accent}`
                  : undefined,
              }}
            >
              {optionStyle.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
