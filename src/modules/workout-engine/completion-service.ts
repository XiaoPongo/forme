import type { FormeRepositories } from "@/lib/repositories";
import type { PlannedExercise } from "@/core/validation/training";
import { detectPersonalRecords, type PersonalRecordCandidate } from "./pr-detection";
import type { SessionGraph } from "./types";
import { SETTINGS_KEYS } from "@/core/types/settings";

/**
 * Completion service (Phase 3) — finalises a session: computes the summary,
 * writes earned personal records (with their reasoning notes), advances the
 * schedule pointer, and clears the live execution state. Completed sessions
 * are immutable afterwards except through the explicit history edit workflow.
 */

export interface CompletedExerciseSummary {
  exerciseId: string;
  name: string;
  setsPlanned: number;
  setsCompleted: number;
  reps: number;
  volumeKg: number;
  bestWeightKg: number | null;
  totalDurationSeconds: number;
  totalDistanceMeters: number;
}

export interface WorkoutSummary {
  sessionId: string;
  durationMinutes: number;
  exercises: CompletedExerciseSummary[];
  exercisesCompleted: number;
  exercisesPlanned: number;
  setsCompleted: number;
  setsPlanned: number;
  totalReps: number;
  totalVolumeKg: number;
  personalRecords: PersonalRecordCandidate[];
  /** How this session compares to the previous one of the same template day. */
  comparison: string | null;
}

export async function completeSession(
  repos: FormeRepositories,
  sessionId: string,
  options?: { notes?: string | null },
): Promise<WorkoutSummary> {
  const graph = await repos.workouts.getFullSession(sessionId);
  if (!graph) throw new Error(`Session ${sessionId} not found.`);
  const { session, exercises } = graph;

  // Persist the user's optional session note BEFORE completing (explicit
  // user content, never overwritten silently).
  if (options?.notes !== undefined) {
    await repos.workouts.updateSessionNotes(sessionId, options.notes);
  }

  const catalogue = await repos.exercises.list();
  const nameById = new Map(catalogue.map((e) => [e.id, e.name] as const));

  // Planned targets for this session (targets live on the session copies).
  const plannedByExercise = new Map<string, number>();
  for (const ex of exercises) {
    plannedByExercise.set(ex.exerciseId, ex.targetSets ?? 0);
  }

  const endedAt = new Date().toISOString();
  await repos.workouts.completeSession(sessionId, endedAt);

  const durationMinutes = Math.max(
    1,
    Math.round((new Date(endedAt).getTime() - new Date(session.startedAt).getTime()) / 60_000),
  );

  const summaries: CompletedExerciseSummary[] = [];
  let setsCompleted = 0;
  let setsPlanned = 0;
  let totalReps = 0;
  let totalVolumeKg = 0;

  for (const ex of exercises) {
    const sets = graph.setsByExercise.get(ex.id) ?? [];
    const completed = sets.filter(
      (s) => (s.reps !== null && s.reps > 0) || (s.durationSeconds !== null && s.durationSeconds > 0) || (s.distanceMeters !== null && s.distanceMeters > 0),
    );
    const reps = completed.reduce((sum, s) => sum + (s.reps ?? 0), 0);
    const volumeKg = completed.reduce((sum, s) => sum + (s.reps ?? 0) * (s.weightKg ?? 0), 0);
    const bestWeightKg = completed.reduce<number | null>(
      (best, s) => ((s.weightKg ?? 0) > (best ?? 0) ? s.weightKg : best),
      null,
    );
    summaries.push({
      exerciseId: ex.exerciseId,
      name: nameById.get(ex.exerciseId) ?? ex.exerciseId,
      setsPlanned: ex.targetSets ?? completed.length,
      setsCompleted: completed.length,
      reps,
      volumeKg,
      bestWeightKg,
      totalDurationSeconds: completed.reduce((sum, s) => sum + (s.durationSeconds ?? 0), 0),
      totalDistanceMeters: completed.reduce((sum, s) => sum + (s.distanceMeters ?? 0), 0),
    });
    setsCompleted += completed.length;
    setsPlanned += ex.targetSets ?? 0;
    totalReps += reps;
    totalVolumeKg += volumeKg;
  }

  // --- Personal records ---
  const prCandidates: PersonalRecordCandidate[] = [];
  const exerciseIds = [...new Set(exercises.map((e) => e.exerciseId))];
  for (const exerciseId of exerciseIds) {
    const existing = await repos.records.listPersonalRecords(session.profileId, exerciseId);
    const priorSessionGraphs = await repos.workouts.listCompletedSessionGraphs(session.profileId, 60);
    const priorSessionsWithSets = priorSessionGraphs.filter((g) =>
      g.exercises.some((e) => e.exerciseId === exerciseId && (g.setsByExercise.get(e.id)?.length ?? 0) > 0),
    ).length;
    const singleGraph: SessionGraph = {
      session: { ...session, status: "completed", endedAt },
      exercises: exercises.filter((e) => e.exerciseId === exerciseId),
      setsByExercise: new Map(
        [...graph.setsByExercise.entries()].filter(([key]) =>
          exercises.some((e) => e.id === key && e.exerciseId === exerciseId),
        ),
      ),
    };
    const candidates = detectPersonalRecords(
      singleGraph,
      new Map([
        [
          exerciseId,
          {
            existing: existing.map((r) => ({
              type: r.type,
              value: r.value,
              repKey: r.type === "weightForReps" ? Number(r.note?.match(/^(\d+) reps/)?.[1] ?? NaN) || undefined : undefined,
            })),
            priorSessionCount: priorSessionsWithSets,
          },
        ],
      ]),
    );
    prCandidates.push(...candidates);
  }
  for (const candidate of prCandidates) {
    await repos.records.addPersonalRecord({
      profileId: session.profileId,
      exerciseId: candidate.exerciseId,
      type: candidate.type,
      value: candidate.value,
      unit: candidate.unit,
      achievedAt: candidate.achievedAt,
      workoutSessionId: sessionId,
      note: candidate.note,
    });
  }

  // --- Comparison with the previous same-day session ---
  let comparison: string | null = null;
  const priorGraphs = await repos.workouts.listCompletedSessionGraphs(session.profileId, 30);
  const priorSameDay = priorGraphs.find(
    (g) => g.session.id !== sessionId && g.session.dayId !== null && g.session.dayId === session.dayId && g.session.startedAt < session.startedAt,
  );
  if (priorSameDay) {
    const priorSets = [...priorSameDay.setsByExercise.values()].flat().length;
    if (setsCompleted > priorSets) {
      comparison = `More sets completed than your last session on this day (${setsCompleted} vs ${priorSets}).`;
    } else if (setsCompleted === priorSets && totalVolumeKg > 0) {
      const priorVolume = [...priorSameDay.setsByExercise.values()]
        .flat()
        .reduce((sum, s) => sum + (s.reps ?? 0) * (s.weightKg ?? 0), 0);
      comparison =
        totalVolumeKg > priorVolume
          ? `Slightly more volume than last time on this day (${Math.round(totalVolumeKg)} kg vs ${Math.round(priorVolume)} kg).`
          : totalVolumeKg === priorVolume
            ? "Matched your previous session on this day."
            : `A little less volume than last time (${Math.round(totalVolumeKg)} kg vs ${Math.round(priorVolume)} kg) — fine on a lighter day.`;
    }
  }

  // --- Schedule pointer + live state cleanup ---
  const schedule = await repos.settings.get(SETTINGS_KEYS.scheduleState);
  if (schedule && schedule.planId === session.planId) {
    const programme = await repos.programmes.getProgramme(schedule.planId);
    const dayCount = programme?.days.length ?? 1;
    const dayIdx = programme?.days.findIndex((d) => d.day.id === session.dayId) ?? -1;
    if (dayIdx >= 0) {
      const next = (dayIdx + 1) % dayCount;
      await repos.settings.set(SETTINGS_KEYS.scheduleState, {
        ...schedule,
        nextDayIndex: next,
        updatedAt: new Date().toISOString(),
      });
    }
  }
  const liveState = await repos.settings.get(SETTINGS_KEYS.activeWorkoutState);
  if (liveState?.sessionId === sessionId) {
    await repos.settings.set(SETTINGS_KEYS.activeWorkoutState, null);
  }

  return {
    sessionId,
    durationMinutes,
    exercises: summaries,
    exercisesCompleted: summaries.filter((s) => s.setsCompleted > 0).length,
    exercisesPlanned: summaries.length,
    setsCompleted,
    setsPlanned,
    totalReps,
    totalVolumeKg,
    personalRecords: prCandidates,
    comparison,
  };
}

/** Planned-exercise lookup for the execution UI (targets live on session rows). */
export function targetsOf(sessionExercise: { targetSets: number | null; targetReps: string | null; targetRestSeconds: number | null }): {
  sets: number;
  reps: string | null;
  restSeconds: number | null;
} {
  return {
    sets: sessionExercise.targetSets ?? 3,
    reps: sessionExercise.targetReps,
    restSeconds: sessionExercise.targetRestSeconds,
  };
}

export type { PlannedExercise };
