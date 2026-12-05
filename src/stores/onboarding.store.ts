"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { STORAGE_KEYS } from "@/core/constants/storage";
import { safeLocalStorage } from "@/lib/storage/local-store";

/**
 * Onboarding wizard progress (localStorage — transient UI state).
 *
 * The durable result of onboarding (created profile, `onboarding.completedAt`)
 * is persisted in IndexedDB via ProfileRepository/SettingsRepository. This
 * store only remembers where the user paused the wizard so a reload resumes
 * at the right step.
 */

export const ONBOARDING_STEPS = [
  "welcome",
  "profile",
  "goals",
  "equipment",
  "schedule",
  "restrictions",
  "done",
] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

interface OnboardingState {
  currentStep: OnboardingStep;
  /** The user opened onboarding at least once (controls Home CTA copy). */
  started: boolean;
  setStep: (step: OnboardingStep) => void;
  start: () => void;
  reset: () => void;
}

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set) => ({
      currentStep: "welcome",
      started: false,
      setStep: (step) => set({ currentStep: step }),
      start: () => set({ started: true, currentStep: "welcome" }),
      reset: () => set({ currentStep: "welcome", started: false }),
    }),
    {
      name: STORAGE_KEYS.onboarding,
      storage: createJSONStorage(() => safeLocalStorage),
      skipHydration: true,
      partialize: (state) => ({ currentStep: state.currentStep, started: state.started }),
    },
  ),
);
