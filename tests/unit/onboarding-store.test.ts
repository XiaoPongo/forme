// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { STORAGE_KEYS } from "@/core/constants/storage";
import {
  ONBOARDING_STEPS,
  useOnboardingStore,
} from "@/stores/onboarding.store";
import { useActiveWorkoutStore } from "@/stores/active-workout.store";

describe("onboarding store", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useOnboardingStore.setState({ currentStep: "welcome", started: false });
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("starts unstarted at welcome", () => {
    const state = useOnboardingStore.getState();
    expect(state.currentStep).toBe("welcome");
    expect(state.started).toBe(false);
    expect(ONBOARDING_STEPS).toEqual(["welcome", "profile", "goals", "equipment", "schedule", "restrictions", "done"]);
  });

  it("start() marks the wizard as started", () => {
    useOnboardingStore.getState().start();
    expect(useOnboardingStore.getState().started).toBe(true);
    expect(useOnboardingStore.getState().currentStep).toBe("welcome");
  });

  it("steps move forward and persist to localStorage", () => {
    useOnboardingStore.getState().start();
    useOnboardingStore.getState().setStep("profile");
    expect(useOnboardingStore.getState().currentStep).toBe("profile");
    const raw = window.localStorage.getItem(STORAGE_KEYS.onboarding);
    const parsed = JSON.parse(raw!) as { state: { currentStep: string; started: boolean } };
    expect(parsed.state.currentStep).toBe("profile");
    expect(parsed.state.started).toBe(true);
  });

  it("wizard progress survives a reload (rehydrate)", async () => {
    window.localStorage.setItem(
      STORAGE_KEYS.onboarding,
      JSON.stringify({ state: { currentStep: "done", started: true }, version: 0 }),
    );
    await useOnboardingStore.persist.rehydrate();
    expect(useOnboardingStore.getState().currentStep).toBe("done");
    expect(useOnboardingStore.getState().started).toBe(true);
  });

  it("reset() returns to the beginning", () => {
    useOnboardingStore.getState().setStep("done");
    useOnboardingStore.getState().reset();
    expect(useOnboardingStore.getState().currentStep).toBe("welcome");
    expect(useOnboardingStore.getState().started).toBe(false);
  });
});

describe("active-workout state machine (Phase 2 scaffold)", () => {
  it("only allows guarded transitions", () => {
    const s = useActiveWorkoutStore.getState();
    s.startDraft();
    expect(useActiveWorkoutStore.getState().status).toBe("draft");

    s.beginSession("session-123");
    expect(useActiveWorkoutStore.getState().status).toBe("in_progress");
    expect(useActiveWorkoutStore.getState().sessionId).toBe("session-123");

    s.finish();
    expect(useActiveWorkoutStore.getState().status).toBe("completed");
    useActiveWorkoutStore.getState().reset();
    expect(useActiveWorkoutStore.getState().status).toBe("idle");
    expect(useActiveWorkoutStore.getState().sessionId).toBeNull();
  });

  it("rejects invalid transitions (no fabricated sessions)", () => {
    useActiveWorkoutStore.getState().reset();
    // idle → in_progress directly is forbidden: no session exists yet.
    useActiveWorkoutStore.getState().beginSession("fake-session");
    expect(useActiveWorkoutStore.getState().status).toBe("idle");
    expect(useActiveWorkoutStore.getState().sessionId).toBeNull();
  });

  it("beginSession requires a real session id", () => {
    useActiveWorkoutStore.getState().reset();
    useActiveWorkoutStore.getState().startDraft();
    useActiveWorkoutStore.getState().beginSession("");
    expect(useActiveWorkoutStore.getState().status).toBe("draft");
    expect(useActiveWorkoutStore.getState().sessionId).toBeNull();
  });
});
