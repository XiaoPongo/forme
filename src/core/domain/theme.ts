export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

/**
 * Pure theme resolution — the DOM side effects live in the ThemeProvider.
 * Kept as pure functions so the behaviour is unit-testable headlessly.
 */

export function isSystemDark(systemPrefersDark: boolean): boolean {
  return systemPrefersDark;
}

/** Resolve a preference to a concrete theme given the system setting. */
export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === "system") {
    return systemPrefersDark ? "dark" : "light";
  }
  return preference;
}

export function applyThemeClass(resolved: ResolvedTheme): void {
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  root.classList.add(resolved);
}

/** Inline, pre-paint theme bootstrap — injected into <head> in app/layout.tsx. */
export const THEME_BOOTSTRAP_SNIPPET = `(function(){try{var raw=localStorage.getItem("forme.preferences.v1");var pref="system";if(raw){var parsed=JSON.parse(raw);if(parsed&&parsed.state&&typeof parsed.state.theme==="string"){pref=parsed.state.theme;}}var dark=pref==="dark"||(pref!=="light"&&pref!=="dark"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var root=document.documentElement;root.classList.remove("light","dark");root.classList.add(dark?"dark":"light");}catch(e){}})();`;
