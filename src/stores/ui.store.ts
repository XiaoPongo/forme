"use client";

import { create } from "zustand";

/**
 * Ephemeral UI state (session-only, deliberately NOT persisted).
 * Currently: PWA update banner visibility.
 */
interface UiState {
  /** A new service worker is installed and waiting to take over. */
  swUpdateAvailable: boolean;
  swUpdateBannerDismissed: boolean;
  setSwUpdateAvailable: (available: boolean) => void;
  dismissSwUpdateBanner: () => void;
}

export const useUiStore = create<UiState>()((set) => ({
  swUpdateAvailable: false,
  swUpdateBannerDismissed: false,
  setSwUpdateAvailable: (available) => set({ swUpdateAvailable: available }),
  dismissSwUpdateBanner: () => set({ swUpdateBannerDismissed: true }),
}));
