import { z } from "zod";

export const READER_THEMES = ["light", "sepia", "eyecare", "dark"] as const;
export type ReaderTheme = (typeof READER_THEMES)[number];

export const READER_FONT_FAMILIES = ["serif", "sans"] as const;
export type ReaderFontFamily = (typeof READER_FONT_FAMILIES)[number];

export const MIN_LINE_HEIGHT = 1.5;
export const MAX_LINE_HEIGHT = 2.2;
export const DEFAULT_LINE_HEIGHT = 1.8;
export const DEFAULT_FONT_FAMILY: ReaderFontFamily = "serif";

export interface ThemeStyle {
  label: string;
  pageBg: string;
  surfaceBg: string;
  text: string;
  mutedText: string;
  border: string;
  accent: string;
}

export const THEME_STYLES: Record<ReaderTheme, ThemeStyle> = {
  light: {
    label: "白天",
    pageBg: "#FFFFFF",
    surfaceBg: "#F8F8F8",
    text: "#2C2C2C",
    mutedText: "rgba(44, 44, 44, 0.55)",
    border: "rgba(44, 44, 44, 0.1)",
    accent: "#A64D4D",
  },
  sepia: {
    label: "宣纸",
    pageBg: "#F9F5F0",
    surfaceBg: "#F2ECE3",
    text: "#2C2C2C",
    mutedText: "rgba(44, 44, 44, 0.58)",
    border: "rgba(44, 44, 44, 0.12)",
    accent: "#A64D4D",
  },
  eyecare: {
    label: "护眼",
    pageBg: "#E8F3E8",
    surfaceBg: "#DDECDD",
    text: "#2B3A2B",
    mutedText: "rgba(43, 58, 43, 0.62)",
    border: "rgba(43, 58, 43, 0.14)",
    accent: "#4E7A52",
  },
  dark: {
    label: "深色",
    pageBg: "#1C1C1E",
    surfaceBg: "#262629",
    text: "#E5E5E0",
    mutedText: "rgba(229, 229, 224, 0.6)",
    border: "rgba(229, 229, 224, 0.12)",
    accent: "#D97A7A",
  },
};

export const FONT_FAMILY_STACKS: Record<ReaderFontFamily, string> = {
  serif:
    '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", Georgia, serif',
  sans: '"Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif',
};

export function clampLineHeight(value: number): number {
  const clamped = Math.min(MAX_LINE_HEIGHT, Math.max(MIN_LINE_HEIGHT, value));
  return Number(clamped.toFixed(1));
}

const ReaderPrefsSchema = z.object({
  fontSize: z
    .number()
    .int()
    .min(12)
    .max(32)
    .describe("Font size in pixels (12–32)"),
  theme: z
    .enum(READER_THEMES)
    .describe("Reader background theme: light, sepia, eyecare, or dark"),
  lineHeight: z
    .number()
    .finite()
    .transform(clampLineHeight)
    .default(DEFAULT_LINE_HEIGHT)
    .catch(DEFAULT_LINE_HEIGHT)
    .describe("Reader line height (1.5–2.2)"),
  fontFamily: z
    .enum(READER_FONT_FAMILIES)
    .default(DEFAULT_FONT_FAMILY)
    .catch(DEFAULT_FONT_FAMILY)
    .describe("Reader font family: serif or sans"),
});

export type ReaderPrefs = z.infer<typeof ReaderPrefsSchema>;

export const DEFAULT_PREFS = {
  fontSize: 18,
  theme: "light",
  lineHeight: DEFAULT_LINE_HEIGHT,
  fontFamily: DEFAULT_FONT_FAMILY,
} as const satisfies ReaderPrefs;

const STORAGE_KEY = "huiyi_reader_prefs";

export function loadPrefs(): ReaderPrefs {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return DEFAULT_PREFS;
  try {
    return ReaderPrefsSchema.parse(JSON.parse(raw));
  } catch (err) {
    if (!(err instanceof SyntaxError) && !(err instanceof z.ZodError))
      throw err;
    return DEFAULT_PREFS;
  }
}

export function savePrefs(prefs: ReaderPrefs): void {
  const normalized: ReaderPrefs = {
    ...prefs,
    lineHeight: clampLineHeight(prefs.lineHeight),
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
}
