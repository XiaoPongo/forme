import type { SessionGraph } from "./types";

/**
 * Training-history analyser (Phase 2C).
 *
 * Reads completed sessions to answer: how consistent is this person, which
 * patterns/muscles have been loaded recently, and what did they actually do
 * per exercise (sets × reps × load) — the input for progression and recovery
 * rules. Self-reported experience is respected, but real history always
 * informs recommendations.
 */

export interface ExerciseHistorySummary {
  exerciseId: string;
  /** Sessions of this exercise, newest first. */
  sessions: Array<{
    sessionId: string;
    startedAt: string;
    sets: Array<{ reps: number | null; weightKg: number | null; rir: number | null; durationSeconds: number | null; distanceMeters: number | null }>;
    allTopOfRange: boolean | null;
    bestWeightKg: number | null;
    totalReps: number;
    totalVolumeKg: number;
  }>;
  lastSessionAt: string | null;
  count: number;
}

export interface HistorySummary {
  totalSessions: number;
  /** ISO date of the last completed session (null = none). */
  lastSessionAt: string | null;
  /** Consecutive completed sessions without a gap > 3 days (trailing). */
  consistencyStreak: number;
  /** Per-exercise history (bounded by the graphs passed in). */
  byExercise: Map<string, ExerciseHistorySummary>;
  /** Pattern → occurrences across recent sessions (classified exercises). */
  recentPatternLoad: Record<string, number>;
}

export function analyseHistory(
  graphs: SessionGraph[],
  exercisePatternById: Map<string, string | null>,
): HistorySummary {
  const byExercise = new Map<string, ExerciseHistorySummary>();
  const recentPatternLoad: Record<string, number> = {};
  const sorted = [...graphs].sort((a, b) => b.session.startedAt.localeCompare(a.session.startedAt));

  for (const graph of sorted) {
    for (const ex of graph.exercises) {
      const sets = graph.setsByExercise.get(ex.id) ?? [];
      const summary = byExercise.get(ex.exerciseId) ?? {
        exerciseId: ex.exerciseId,
        sessions: [],
        lastSessionAt: null,
        count: 0,
      };
      const totalReps = sets.reduce((s, set) => s + (set.reps ?? 0), 0);
      const totalVolumeKg = sets.reduce((s, set) => s + (set.reps ?? 0) * (set.weightKg ?? 0), 0);
      const bestWeightKg = sets.reduce((best, set) => Math.max(best, set.weightKg ?? 0), 0) || null;
      summary.sessions.push({
        sessionId: graph.session.id,
        startedAt: graph.session.startedAt,
        sets: sets.map((set) => ({
          reps: set.reps,
          weightKg: set.weightKg,
          rir: set.rir,
          durationSeconds: set.durationSeconds,
          distanceMeters: set.distanceMeters,
        })),
        allTopOfRange: null, // filled by the progression engine against targets
        bestWeightKg,
        totalReps,
        totalVolumeKg,
      });
      summary.count += 1;
      if (summary.lastSessionAt === null) summary.lastSessionAt = graph.session.startedAt;
      byExercise.set(ex.exerciseId, summary);
    }

    for (const ex of graph.exercises) {
      const pattern = exercisePatternById.get(ex.exerciseId);
      if (pattern) {
        recentPatternLoad[pattern] = (recentPatternLoad[pattern] ?? 0) + 1;
      }
    }
  }

  // Consistency: walk sessions newest → oldest, count the streak of sessions
  // no more than 3 days apart.
  let streak = 0;
  for (let i = 0; i < sorted.length; i++) {
    const current = sorted[i]!.session.startedAt;
    if (i === 0) {
      streak = 1;
      continue;
    }
    const previous = sorted[i - 1]!.session.startedAt;
    const gapDays =
      (new Date(previous).getTime() - new Date(current).getTime()) / 86_400_000;
    if (gapDays <= 3.5) streak += 1;
    else break;
  }

  return {
    totalSessions: sorted.length,
    lastSessionAt: sorted[0]?.session.startedAt ?? null,
    consistencyStreak: streak,
    byExercise,
    recentPatternLoad,
  };
}

/** Parse "8-10" / "12+" / "30-40s" style targets into a numeric range. */
export function parseRepTarget(target: string | null): { min: number; max: number } | null {
  if (!target) return null;
  const cleaned = target.trim().toLowerCase();
  const range = cleaned.match(/^(\d+)\s*-\s*(\d+)$/);
  if (range) return { min: Number(range[1]), max: Number(range[2]) };
  const plus = cleaned.match(/^(\d+)\s*\+$/);
  if (plus) return { min: Number(plus[1]), max: Number(plus[1]) + 4 };
  const amrap = cleaned.includes("amrap");
  if (amrap) return null;
  const single = cleaned.match(/^(\d+)$/);
  if (single) return { min: Number(single[1]), max: Number(single[1]) };
  return null;
}

/** Whether every prescribed set landed at the top of the target rep range. */
export function allSetsAtTopOfRange(
  sets: Array<{ reps: number | null; rir: number | null }>,
  target: string | null,
): boolean | null {
  const range = parseRepTarget(target);
  if (!range) return null;
  const relevant = sets.filter((s) => s.reps !== null);
  if (relevant.length === 0) return null;
  return relevant.every((s) => (s.reps ?? 0) >= range.max);
}

/** Plain-language description of what the user did last time for one exercise. */
export function describeLastPerformance(summary: ExerciseHistorySummary | undefined): string | null {
  if (!summary || summary.sessions.length === 0) return null;
  const last = summary.sessions[0]!;
  const parts: string[] = [];
  if (last.sets.length > 0) {
    const weighted = last.sets.some((s) => (s.weightKg ?? 0) > 0);
    if (weighted) {
      const best = last.bestWeightKg ?? 0;
      parts.push(`${last.sets.length} sets, top set ${best} kg`);
    } else if (last.sets.some((s) => (s.durationSeconds ?? 0) > 0)) {
      parts.push(`${last.sets.length} timed sets`);
    } else {
      const reps = last.sets.map((s) => s.reps ?? 0);
      parts.push(`${last.sets.length} sets × ${Math.max(...reps)} reps`);
    }
  } else {
    parts.push("logged but no sets completed");
  }
  return parts.join(" · ");
}
