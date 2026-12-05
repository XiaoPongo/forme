import type { FormeRepositories } from "@/lib/repositories";
import type { PlannedExercise } from "@/core/validation/training";
import type { WorkoutExerciseRecord } from "@/core/types/workout";
import { currentLocalDay } from "@/core/domain/day";
import { applyRecoveryToPrescriptions } from "./apply-recovery";
import {
  evaluateRecovery,
  describeRecoveryState,
} from "./recovery-evaluator";
import { analyseHistory } from "./history-analyser";
import type { RecoveryDecision } from "./types";
import { SETTINGS_KEYS } from "@/core/types/settings";
import { generateAndActivateProgramme } from "./generate-service";
import { writeSchedule, advancePointer, computeNextSession } from "./schedule";

/**
 * Session service (Phase 3) — starts, resumes and finishes workouts.
 *
 * Data integrity rules:
 * - Starting a workout COPIES prescriptions into session rows — later template
 *   edits never touch active or completed sessions.
 * - Recovery adjustments are applied to the COPY, with their reasons stored in
 *   the exercise notes (explainable, auditable).
 * - The active session state (position + rest timer) is persisted to
 *   appSettings on EVERY mutation so an interrupted session survives reloads.
 */

export interface StartSessionResult {
  sessionId: string;
  recovery: RecoveryDecision;
  notes: string[];
}

export async function startSessionFromDay(
  repos: FormeRepositories,
  profileId: string,
  dayIndex: number,
  /** Preview edits (replace/remove/reorder/sets) — copied into the session. */
  prescriptionOverrides?: PlannedExercise[],
): Promise<StartSessionResult> {
  const programme = await repos.programmes.getActiveProgramme(profileId);
  if (!programme) throw new Error("No active programme — generate one first.");
  const day = programme.days[dayIndex];
  if (!day) throw new Error(`Programme day ${dayIndex} not found.`);
  // The TEMPLATE is never modified silently: overrides apply to this
  // session's copy only. Persisting them to the template is an explicit,
  // separate action in the preview UI.
  const effectivePrescriptions = prescriptionOverrides ?? day.prescriptions;

  // Block starting while another session is active (resume instead).
  const active = await repos.workouts.getActiveSession(profileId);
  if (active) {
    throw new Error(`Session "${active.name}" is already in progress — resume it from Home.`);
  }

  // Recovery decision for THIS session.
  const patternById = new Map<string, string | null>();
  const catalogue = await repos.exercises.list();
  for (const ex of catalogue) patternById.set(ex.id, ex.movementPattern);
  const recentSessions = await repos.workouts.listCompletedSessionGraphs(profileId, 14);
  const history = analyseHistory(recentSessions, patternById);
  const recoveryEntries = await repos.wellbeing.listRecoveryEntries(profileId, 1);
  const latestRecovery = recoveryEntries[0] ?? null;
  const lastSleep = await repos.wellbeing.getLatestSleepEntry(profileId);
  const decision = evaluateRecovery({
    latestRecovery,
    lastSleep,
    consistencyStreak: history.consistencyStreak,
    upcomingDayPatterns: day.patternFocus,
    recentPatternLoad: history.recentPatternLoad,
  });

  const { prescriptions, notes } = applyRecoveryToPrescriptions(effectivePrescriptions, decision);
  if (prescriptions.length === 0) {
    throw new Error("This day has no exercises — edit the day in the programme view first.");
  }

  const dayContext = currentLocalDay(new Date());
  const { session } = await repos.workouts.createSession(
    {
      profileId,
      planId: programme.plan.id,
      dayId: day.day.id,
      name: day.day.name ?? day.day.focus ?? "Workout",
      localDate: dayContext.localDate,
      utcOffsetMinutes: dayContext.utcOffsetMinutes,
      exercises: prescriptions.map((p) => ({
        exerciseId: p.exerciseId,
        orderIndex: p.orderIndex,
        targetSets: p.targetSets,
        targetReps: p.targetReps,
        targetRestSeconds: p.targetRestSeconds,
        notes: p.notes,
        slotPattern: p.slotPattern ?? null,
        slotLabel: p.slotLabel ?? null,
        loadGuidance: p.loadGuidance ?? null,
      })),
    },
  );

  // Persist the execution position.
  await repos.settings.set(SETTINGS_KEYS.activeWorkoutState, {
    sessionId: session.id,
    currentExerciseIndex: 0,
    currentSetIndex: 0,
    restEndsAt: null,
    restDurationSeconds: null,
    elapsedBeforePauseMs: 0,
    lastResumeAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  return { sessionId: session.id, recovery: decision, notes };
}

/** Resume helper: return the active session + persisted position, or null. */
export async function getResumableSession(
  repos: FormeRepositories,
  profileId: string,
): Promise<{
  sessionId: string;
  state: {
    sessionId: string;
    currentExerciseIndex: number;
    currentSetIndex: number;
    restEndsAt: string | null;
    restDurationSeconds: number | null;
    elapsedBeforePauseMs: number;
    lastResumeAt: string | null;
    updatedAt: string;
  } | null;
} | null> {
  const active = await repos.workouts.getActiveSession(profileId);
  if (!active) return null;
  const state = await repos.settings.get(SETTINGS_KEYS.activeWorkoutState);
  if (state && state.sessionId !== active.id) {
    // Stale pointer (e.g. session finished in another tab) — ignore.
    return { sessionId: active.id, state: null };
  }
  return { sessionId: active.id, state };
}

export async function persistExecutionState(
  repos: FormeRepositories,
  state: {
    sessionId: string;
    currentExerciseIndex: number;
    currentSetIndex: number;
    restEndsAt: string | null;
    restDurationSeconds: number | null;
    elapsedBeforePauseMs: number;
    lastResumeAt: string | null;
    updatedAt: string;
  },
): Promise<void> {
  await repos.settings.set(SETTINGS_KEYS.activeWorkoutState, state);
}

export async function clearActiveWorkoutState(repos: FormeRepositories): Promise<void> {
  await repos.settings.set(SETTINGS_KEYS.activeWorkoutState, null);
}

export { evaluateRecovery, describeRecoveryState, generateAndActivateProgramme, writeSchedule, advancePointer, computeNextSession };
export type { PlannedExercise, WorkoutExerciseRecord };
