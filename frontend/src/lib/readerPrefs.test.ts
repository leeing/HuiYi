import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_PREFS,
  THEME_STYLES,
  loadPrefs,
  savePrefs,
} from "./readerPrefs";

afterEach(() => {
  localStorage.clear();
});

describe("readerPrefs", () => {
  it("returns defaults when nothing is stored", () => {
    const prefs = loadPrefs();
    expect(prefs).toEqual(DEFAULT_PREFS);
    expect(prefs.lineHeight).toBe(1.8);
    expect(prefs.fontFamily).toBe("serif");
  });

  it("saves and loads prefs correctly", () => {
    savePrefs({
      fontSize: 20,
      theme: "dark",
      lineHeight: 2.0,
      fontFamily: "sans",
    });
    const prefs = loadPrefs();
    expect(prefs).toEqual({
      fontSize: 20,
      theme: "dark",
      lineHeight: 2.0,
      fontFamily: "sans",
    });
  });

  it("returns defaults on corrupt JSON", () => {
    localStorage.setItem("huiyi_reader_prefs", "not-json");
    const prefs = loadPrefs();
    expect(prefs).toEqual(DEFAULT_PREFS);
  });

  it("returns defaults when stored value fails schema", () => {
    localStorage.setItem(
      "huiyi_reader_prefs",
      JSON.stringify({ fontSize: "big", theme: "invalid" }),
    );
    const prefs = loadPrefs();
    expect(prefs).toEqual(DEFAULT_PREFS);
  });

  it("accepts sepia and eyecare themes", () => {
    savePrefs({
      fontSize: 16,
      theme: "sepia",
      lineHeight: 1.8,
      fontFamily: "serif",
    });
    expect(loadPrefs().theme).toBe("sepia");

    savePrefs({
      fontSize: 16,
      theme: "eyecare",
      lineHeight: 1.8,
      fontFamily: "serif",
    });
    expect(loadPrefs().theme).toBe("eyecare");
  });

  it("falls back safely for legacy JSON containing only fontSize and theme", () => {
    localStorage.setItem(
      "huiyi_reader_prefs",
      JSON.stringify({ fontSize: 20, theme: "sepia" }),
    );
    expect(loadPrefs()).toEqual({
      fontSize: 20,
      theme: "sepia",
      lineHeight: 1.8,
      fontFamily: "serif",
    });
  });

  it("clamps out-of-range lineHeight on save and load", () => {
    savePrefs({
      fontSize: 18,
      theme: "light",
      lineHeight: 0.9,
      fontFamily: "serif",
    });
    expect(loadPrefs().lineHeight).toBe(1.5);

    localStorage.setItem(
      "huiyi_reader_prefs",
      JSON.stringify({
        fontSize: 18,
        theme: "light",
        lineHeight: 3.4,
        fontFamily: "unknown",
      }),
    );
    expect(loadPrefs()).toEqual({
      fontSize: 18,
      theme: "light",
      lineHeight: 2.2,
      fontFamily: "serif",
    });
  });

  it("exposes crisp accessible THEME_STYLES for all themes", () => {
    expect(THEME_STYLES.light.pageBg).toBe("#FFFFFF");
    expect(THEME_STYLES.light.text).toBe("#2C2C2C");
    expect(THEME_STYLES.sepia.pageBg).toBe("#F9F5F0");
    expect(THEME_STYLES.sepia.text).toBe("#2C2C2C");
    expect(THEME_STYLES.eyecare.pageBg).toBe("#E8F3E8");
    expect(THEME_STYLES.eyecare.text).toBe("#2B3A2B");
    expect(THEME_STYLES.dark.pageBg).toBe("#1C1C1E");
    expect(THEME_STYLES.dark.text).toBe("#E5E5E0");
  });
});
