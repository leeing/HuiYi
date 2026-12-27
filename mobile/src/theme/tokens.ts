export const COLORS = {
  xuanPaper: "#F9F5F0",
  xuanSurface: "#F2ECE3",
  cardWhite: "#FFFFFF",
  inkDark: "#2C2C2C",
  inkMuted: "#6B6560",
  inkSubtle: "#9A928A",
  warmRed: "#A64D4D",
  warmRedLight: "#F5E9E9",
  borderLight: "rgba(44, 44, 44, 0.1)",
  borderMedium: "rgba(44, 44, 44, 0.18)",
  sage: "#4E7A52",
  amber: "#D9A441",
  rose: "#C46B6B",
  indigo: "#5C74A1",
  overlay: "rgba(28, 28, 30, 0.45)",
  danger: "#B33A3A",
  success: "#3F6F4E",
} as const;

export const READER_THEME_KEYS = ["sepia", "eyecare", "light", "dark"] as const;
export type ReaderTheme = (typeof READER_THEME_KEYS)[number];

export interface ReaderThemeStyle {
  id: ReaderTheme;
  label: string;
  pageBg: string;
  surfaceBg: string;
  text: string;
  mutedText: string;
  border: string;
  accent: string;
}

export const READER_THEMES: Record<ReaderTheme, ReaderThemeStyle> = {
  sepia: {
    id: "sepia",
    label: "宣纸",
    pageBg: "#F9F5F0",
    surfaceBg: "#F2ECE3",
    text: "#2C2C2C",
    mutedText: "rgba(44, 44, 44, 0.58)",
    border: "rgba(44, 44, 44, 0.12)",
    accent: "#A64D4D",
  },
  eyecare: {
    id: "eyecare",
    label: "护眼",
    pageBg: "#E8F3E8",
    surfaceBg: "#DDECDD",
    text: "#2B3A2B",
    mutedText: "rgba(43, 58, 43, 0.62)",
    border: "rgba(43, 58, 43, 0.14)",
    accent: "#4E7A52",
  },
  light: {
    id: "light",
    label: "白天",
    pageBg: "#FFFFFF",
    surfaceBg: "#F8F8F8",
    text: "#2C2C2C",
    mutedText: "rgba(44, 44, 44, 0.55)",
    border: "rgba(44, 44, 44, 0.1)",
    accent: "#A64D4D",
  },
  dark: {
    id: "dark",
    label: "深色",
    pageBg: "#1C1C1E",
    surfaceBg: "#262629",
    text: "#E5E5E0",
    mutedText: "rgba(229, 229, 224, 0.6)",
    border: "rgba(229, 229, 224, 0.12)",
    accent: "#D97A7A",
  },
};

export const HIGHLIGHT_COLOR_KEYS = ["amber", "sage", "rose", "indigo"] as const;
export type HighlightColorKey = (typeof HIGHLIGHT_COLOR_KEYS)[number];

export interface HighlightColorStyle {
  id: HighlightColorKey;
  label: string;
  swatch: string;
  tint: string;
  text: string;
}

export const HIGHLIGHT_COLORS: Record<HighlightColorKey, HighlightColorStyle> = {
  amber: {
    id: "amber",
    label: "琥珀",
    swatch: "#D9A441",
    tint: "rgba(217, 164, 65, 0.18)",
    text: "#8A6216",
  },
  sage: {
    id: "sage",
    label: "青黛",
    swatch: "#689170",
    tint: "rgba(104, 145, 112, 0.18)",
    text: "#355E3D",
  },
  rose: {
    id: "rose",
    label: "朱砂",
    swatch: "#C46B6B",
    tint: "rgba(196, 107, 107, 0.18)",
    text: "#8C3B3B",
  },
  indigo: {
    id: "indigo",
    label: "靛蓝",
    swatch: "#5C74A1",
    tint: "rgba(92, 116, 161, 0.18)",
    text: "#33476E",
  },
};

export const fontSize = {
  xs: 12,
  sm: 13,
  base: 15,
  md: 16,
  lg: 18,
  xl: 22,
  xxl: 28,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radius = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const MIN_READER_FONT_SIZE = 14;
export const MAX_READER_FONT_SIZE = 30;
export const DEFAULT_READER_FONT_SIZE = 18;
export const MIN_LINE_HEIGHT = 1.5;
export const MAX_LINE_HEIGHT = 2.2;
export const DEFAULT_LINE_HEIGHT = 1.8;

export function clampLineHeight(value: number): number {
  const clamped = Math.min(MAX_LINE_HEIGHT, Math.max(MIN_LINE_HEIGHT, value));
  return Number(clamped.toFixed(1));
}

export function getHighlightStyle(color: string): HighlightColorStyle {
  if (color in HIGHLIGHT_COLORS) {
    return HIGHLIGHT_COLORS[color as HighlightColorKey];
  }
  return HIGHLIGHT_COLORS.amber;
}
