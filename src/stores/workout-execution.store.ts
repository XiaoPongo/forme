"use client";

import { create } from "zustand";
import type { WorkoutExerciseRecord, WorkoutSetRecord } from "@/core/types/workout";

/**
 * Live workout-execution state (Zustand, session-scoped).
 *
 * Durability model: set rows live in IndexedDB (written on every log), and the
 * execution POSITION + rest timer live in appSettings (written on every
 * transition via persistExecutionState). This store holds the in-memory view;
 * a reload rebuilds everything from the durable stores. The rest timer is an
 * ABSOLUTE wall-clock timestamp — remaining time is always derived from
 * Date.now(), never from interval counting, so backgrounding/throttling and
 * navigation within the app cannot corrupt it.
 */

export interface LoggedSetDraft {
  reps: number | null;
  weightKg: number | null;
  rir: number | null;
  durationSeconds: number | null;
  distanceMeters: number | null;
  notes: string | null;
}

interface ExecutionState {
  sessionId: string | null;
  sessionName: string;
  exercises: WorkoutExerciseRecord[];
  setsByExercise: Map<string, WorkoutSetRecord[]>;
  currentExerciseIndex: number;
  /** The set number the user is working on (0-based, may exceed target). */
  currentSetIndex: number;
  /** Absolute end timestamp (ms since epoch) of the running rest, or null. */
  restEndsAt: number | null;
  restDurationSeconds: number | null;
  paused: boolean;
  elapsedBeforePauseMs: number;
  lastResumeAt: number | null;
  finishedSummaryOpen: boolean;

  hydrate: (input: {
    sessionId: string;
    sessionName: string;
    exercises: WorkoutExerciseRecord[];
    setsByExercise: Map<string, WorkoutSetRecord[]>;
    currentExerciseIndex: number;
    currentSetIndex: number;
    restEndsAt: number | null;
    restDurationSeconds: number | null;
    elapsedBeforePauseMs: number;
    lastResumeAt: number | null;
  }) => void;
  setExercises: (exercises: WorkoutExerciseRecord[]) => void;
  recordSet: (sessionExerciseId: string, set: WorkoutSetRecord) => void;
  removeSetRow: (setId: string) => void;
  goToExercise: (index: number) => void;
  nextSet: () => void;
  startRest: (seconds: number) => void;
  stopRest: () => void;
  pause: () => void;
  resume: () => void;
  closeSummary: () => void;
}

export const useWorkoutExecution = create<ExecutionState>()((set) => ({
  sessionId: null,
  sessionName: "",
  exercises: [],
  setsByExercise: new Map(),
  currentExerciseIndex: 0,
  currentSetIndex: 0,
  restEndsAt: null,
  restDurationSeconds: null,
  paused: false,
  elapsedBeforePauseMs: 0,
  lastResumeAt: null,
  finishedSummaryOpen: false,

  hydrate: (input) => set({ ...input, paused: false, finishedSummaryOpen: false }),
  setExercises: (exercises) => set({ exercises }),
  recordSet: (sessionExerciseId, workoutSet) =>
    set((state) => {
      const list = state.setsByExercise.get(sessionExerciseId) ?? [];
      const next = new Map(state.setsByExercise);
      next.set(sessionExerciseId, [...list, workoutSet]);
      return { setsByExercise: next };
    }),
  removeSetRow: (setId) =>
    set((state) => {
      const next = new Map(state.setsByExercise);
      for (const [key, list] of next) {
        next.set(
          key,
          list.filter((s) => s.id !== setId),
        );
      }
      return { setsByExercise: next };
    }),
  goToExercise: (index) => set({ currentExerciseIndex: index, currentSetIndex: 0 }),
  nextSet: () => set((state) => ({ currentSetIndex: state.currentSetIndex + 1 })),
  startRest: (seconds) =>
    set({
      restEndsAt: Date.now() + seconds * 1000,
      restDurationSeconds: seconds,
    }),
  stopRest: () => set({ restEndsAt: null, restDurationSeconds: null }),
  pause: () =>
    set((state) => ({
      paused: true,
      elapsedBeforePauseMs:
        state.elapsedBeforePauseMs + (state.lastResumeAt ? Date.now() - state.lastResumeAt : 0),
      lastResumeAt: null,
      restEndsAt: null,
    })),
  resume: () => set({ paused: false, lastResumeAt: Date.now() }),
  closeSummary: () => set({ finishedSummaryOpen: false }),
}));

/** Remaining rest seconds derived from the wall clock (never interval-counted). */
export function remainingRestSeconds(restEndsAt: number | null): number | null {
  if (restEndsAt === null) return null;
  return Math.max(0, Math.ceil((restEndsAt - Date.now()) / 1000));
}
