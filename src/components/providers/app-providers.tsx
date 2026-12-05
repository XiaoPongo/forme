"use client";

import { useEffect, type ReactNode } from "react";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { applyPendingUpdate, reloadOnControllerChange, registerServiceWorker } from "@/lib/pwa/register";
import { usePreferencesStore } from "@/stores/prefs.store";
import { useOnboardingStore } from "@/stores/onboarding.store";
import { useUiStore } from "@/stores/ui.store";

/**
 * Rehydrates persisted stores and registers the service worker.
 * All client-side providers live here so the server HTML stays free of
 * browser-dependent rendering.
 *
 * Update contract: a waiting worker always re-arms the banner on every page
 * load (not just on the `updatefound` event of the page that downloaded it) —
 * so pressing "Later" genuinely defers the update, and the offer returns on
 * the next visit until the user approves or every tab closes.
 */
export function AppProviders({ children }: { children: ReactNode }) {
  // Persisted stores hydrate explicitly after mount (skipHydration: true)
  // to avoid an SSR/client markup mismatch.
  useEffect(() => {
    void usePreferencesStore.persist.rehydrate();
    void useOnboardingStore.persist.rehydrate();
  }, []);

  useEffect(() => {
    reloadOnControllerChange();
    const armUpdateBanner = (registration: ServiceWorkerRegistration) => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        useUiStore.getState().setSwUpdateAvailable(true);
      }
    };
    void registerServiceWorker({
      onUpdate: (registration) => {
        useUiStore.getState().setSwUpdateAvailable(true);
        pendingUpdateRegistration = registration;
      },
    }).then((registration) => {
      if (registration) {
        pendingUpdateRegistration = registration;
        armUpdateBanner(registration);
      }
    });
  }, []);

  return <ThemeProvider>{children}</ThemeProvider>;
}

let pendingUpdateRegistration: ServiceWorkerRegistration | null = null;

/**
 * Apply the waiting service-worker update (used by the update banner's
 * "Reload" action). Returns false when there is nothing waiting.
 */
export function applyServiceWorkerUpdate(): boolean {
  if (pendingUpdateRegistration) {
    return applyPendingUpdate(pendingUpdateRegistration);
  }
  // Registration ref lost (e.g. after HMR) — resolve it fresh.
  if ("serviceWorker" in navigator) {
    void navigator.serviceWorker.getRegistration().then((registration) => {
      if (registration && applyPendingUpdate(registration)) {
        pendingUpdateRegistration = registration;
      }
    });
  }
  return false;
}
