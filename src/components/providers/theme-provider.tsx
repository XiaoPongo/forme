"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { applyThemeClass, resolveTheme, type ResolvedTheme, type ThemePreference } from "@/core/domain/theme";
import { usePreferencesStore } from "@/stores/prefs.store";

interface ThemeContextValue {
  /** The concrete theme currently applied to <html>. */
  resolvedTheme: ResolvedTheme;
  /** The user's stored preference (may be "system"). */
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const THEME_COLOR_BY_THEME: Record<ResolvedTheme, string> = {
  light: "#faf9f6",
  dark: "#161511",
};

/**
 * Applies the stored theme preference to the document and keeps it in sync
 * with the OS setting. The pre-paint bootstrap (inline script in layout.tsx)
 * has already set the right class before hydration; this provider owns all
 * *changes* afterwards.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const preference = usePreferencesStore((s) => s.theme);
  const setTheme = usePreferencesStore((s) => s.setTheme);

  // System preference via useSyncExternalStore — no setState-in-effect,
  // stays in sync with OS changes, SSR-safe (server snapshot: false).
  const subscribeSystemDark = useCallback((onStoreChange: () => void) => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", onStoreChange);
    return () => media.removeEventListener("change", onStoreChange);
  }, []);
  const getSystemDark = useCallback(() => window.matchMedia("(prefers-color-scheme: dark)").matches, []);
  const systemPrefersDark = useSyncExternalStore(subscribeSystemDark, getSystemDark, () => false);

  const resolvedTheme = resolveTheme(preference, systemPrefersDark);

  useEffect(() => {
    applyThemeClass(resolvedTheme);
    // Keep the browser chrome tinted to match (Android PWA requirement).
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", THEME_COLOR_BY_THEME[resolvedTheme]);
  }, [resolvedTheme]);

  const setPreference = useCallback(
    (next: ThemePreference) => {
      setTheme(next);
    },
    [setTheme],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({ resolvedTheme, preference, setPreference }),
    [resolvedTheme, preference, setPreference],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside <ThemeProvider>");
  }
  return ctx;
}
