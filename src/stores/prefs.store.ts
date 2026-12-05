"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { STORAGE_KEYS } from "@/core/constants/storage";
import { safeLocalStorage } from "@/lib/storage/local-store";
import type { ThemePreference } from "@/core/domain/theme";

/**
 * Client preferences (localStorage — see DEVELOPMENT_GUIDELINES.md for why
 * theme lives here and not in IndexedDB: it must be applied before first paint).
 *
 * `skipHydration: true` + explicit `rehydrate()` in AppProviders avoids an
 * SSR/client hydration mismatch: the server renders defaults, the inline theme
 * bootstrap script in layout.tsx already applied the right theme class before
 * React runs.
 */
interface PreferencesState {
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
}

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      theme: "system",
      setTheme: (theme) => set({ theme }),
    }),
    {
      name: STORAGE_KEYS.preferences,
      storage: createJSONStorage(() => safeLocalStorage),
      skipHydration: true,
      partialize: (state) => ({ theme: state.theme }),
    },
  ),
);
