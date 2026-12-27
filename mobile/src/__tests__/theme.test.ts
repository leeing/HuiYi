import { describe, expect, it } from "vitest";
import {
  clampLineHeight,
  COLORS,
  fontSize,
  getHighlightStyle,
  HIGHLIGHT_COLOR_KEYS,
  HIGHLIGHT_COLORS,
  radius,
  READER_THEME_KEYS,
  READER_THEMES,
  spacing,
} from "../theme/tokens";

function hexToRelativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = hexToRelativeLuminance(hexA);
  const lumB = hexToRelativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("theme tokens", () => {
  it("exports core Oriental palette and numeric scales", () => {
    expect(COLORS.xuanPaper).toBe("#F9F5F0");
    expect(COLORS.inkDark).toBe("#2C2C2C");
    expect(COLORS.warmRed).toBe("#A64D4D");
    expect(fontSize.base).toBeGreaterThan(fontSize.xs);
    expect(spacing.lg).toBeGreaterThan(spacing.sm);
    expect(radius.lg).toBeGreaterThan(radius.sm);
  });

  it("defines 4 distinct reader themes with readable text contrast (>= 4.5:1)", () => {
    expect(READER_THEME_KEYS).toEqual(["sepia", "eyecare", "light", "dark"]);
    const backgrounds = new Set<string>();
    for (const key of READER_THEME_KEYS) {
      const theme = READER_THEMES[key];
      backgrounds.add(theme.pageBg);
      expect(contrastRatio(theme.pageBg, theme.text)).toBeGreaterThanOrEqual(4.5);
    }
    expect(backgrounds.size).toBe(4);
    expect(contrastRatio(READER_THEMES.light.pageBg, READER_THEMES.dark.pageBg)).toBeGreaterThan(10);
  });

  it("defines 4 distinct highlight colors with safe fallback", () => {
    expect(HIGHLIGHT_COLOR_KEYS).toEqual(["amber", "sage", "rose", "indigo"]);
    const swatches = new Set(HIGHLIGHT_COLOR_KEYS.map((k) => HIGHLIGHT_COLORS[k].swatch));
    expect(swatches.size).toBe(4);
    expect(getHighlightStyle("rose").id).toBe("rose");
    expect(getHighlightStyle("unknown").id).toBe("amber");
  });

  it("clamps line height cleanly", () => {
    expect(clampLineHeight(1.0)).toBe(1.5);
    expect(clampLineHeight(2.8)).toBe(2.2);
    expect(clampLineHeight(1.74)).toBe(1.7);
  });
});
