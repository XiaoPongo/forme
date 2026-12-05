// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyThemeClass, resolveTheme } from "@/core/domain/theme";
import { STORAGE_KEYS } from "@/core/constants/storage";
import { usePreferencesStore } from "@/stores/prefs.store";

describe("theme resolution (pure logic)", () => {
  it("resolves system preference", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
  });

  it("applies the resolved class to <html>", () => {
    applyThemeClass("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.classList.contains("light")).toBe(false);
    applyThemeClass("light");
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });
});

describe("theme preference persistence (zustand + localStorage)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    usePreferencesStore.setState({ theme: "system" });
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("updates the preference in the store", () => {
    usePreferencesStore.getState().setTheme("dark");
    expect(usePreferencesStore.getState().theme).toBe("dark");
  });

  it("writes the preference to localStorage under the forme key", () => {
    usePreferencesStore.getState().setTheme("light");
    const raw = window.localStorage.getItem(STORAGE_KEYS.preferences);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!) as { state: { theme: string } };
    expect(parsed.state.theme).toBe("light");
  });

  it("survives a 'reload' (rehydrate from storage)", async () => {
    // Write storage as the persist middleware would after a set, simulating a
    // previous session; external setState would itself be persisted, so the
    // storage is authored directly.
    window.localStorage.setItem(
      STORAGE_KEYS.preferences,
      JSON.stringify({ state: { theme: "dark" }, version: 0 }),
    );
    await usePreferencesStore.persist.rehydrate();
    expect(usePreferencesStore.getState().theme).toBe("dark");
  });

  it("falls back to system when storage is empty", async () => {
    await usePreferencesStore.persist.rehydrate();
    expect(usePreferencesStore.getState().theme).toBe("system");
  });
});
