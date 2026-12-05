"use client";

import { create } from "zustand";

/**
 * Active-workout state — PHASE 2 SCAFFOLD (intentionally minimal).
 *
 * The workout engine module (see modules/workout-engine/README.md) will drive
 * this store when session tracking is implemented: a persisted draft is
 * planned to live in IndexedDB (via WorkoutRepository) so an in-progress
 * session survives a reload, with this store holding only the live UI state.
 *
 * The transitions below are the guardrails that implementation must fit; they
 * are covered by unit tests so the state machine cannot silently drift. No
 * workout UI uses this store yet, and no fake session data is ever created.
 */

export type ActiveWorkoutStatus = "idle" | "draft" | "in_progress" | "completed";

interface ActiveWorkoutState {
  status: ActiveWorkoutStatus;
  /** Set once a real session row exists (Phase 2). Never fabricated. */
  sessionId: string | null;
  startDraft: () => void;
  beginSession: (sessionId: string) => void;
  finish: () => void;
  reset: () => void;
}

const ALLOWED_TRANSITIONS: Record<ActiveWorkoutStatus, readonly ActiveWorkoutStatus[]> = {
  idle: ["draft"],
  draft: ["in_progress", "idle"],
  in_progress: ["completed", "idle"],
  completed: ["idle"],
};

function transitionAllowed(from: ActiveWorkoutStatus, to: ActiveWorkoutStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export const useActiveWorkoutStore = create<ActiveWorkoutState>()((set) => ({
  status: "idle",
  sessionId: null,
  startDraft: () =>
    set((state) => (transitionAllowed(state.status, "draft") ? { status: "draft" } : state)),
  beginSession: (sessionId) =>
    set((state) =>
      transitionAllowed(state.status, "in_progress") && sessionId
        ? { status: "in_progress", sessionId }
        : state,
    ),
  finish: () =>
    set((state) =>
      transitionAllowed(state.status, "completed")
        ? { status: "completed", sessionId: state.sessionId }
        : state,
    ),
  reset: () => set({ status: "idle", sessionId: null }),
}));

/** Exported for tests — the machine is the contract. */
export const activeWorkoutTransitions = ALLOWED_TRANSITIONS;
