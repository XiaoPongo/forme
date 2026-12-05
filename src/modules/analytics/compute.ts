import type { SessionGraph } from "@/modules/workout-engine/types";
import type { CardioSessionRecord } from "@/core/types/training";
import type { MovementPattern } from "@/core/types/exercise";

/**
 * Analytics computations (Phase 4, Stage 2) — every number is derived from
 * persisted records the user actually logged. No estimates for missing data:
 * weeks without workouts produce no bucket, never an interpolated one. All
 * functions are pure so they can be unit-tested.
 */

export interface WeekBucket {
  /** ISO date (Monday) of the week start. */
  weekStart: string;
  volumeKg: number;
  sets: number;
  reps: number;
  sessions: number;
}

/**
 * Week start for an ISO date string. `weekStartDay` is the weekday the week
 * begins on (0=Sunday, 1=Monday — the app default; configurable in Settings).
 */
export function weekStartOf(localDate: string, weekStartDay: 0 | 1 = 1): string {
  const d = new Date(`${localDate}T00:00:00Z`);
  const day = d.getUTCDay(); // 0 = Sunday
  const diff = (day - weekStartDay + 7) % 7;
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
}

function emptyBucket(weekStart: string): WeekBucket {
  return { weekStart, volumeKg: 0, sets: 0, reps: 0, sessions: 0 };
}

// NOTE: the workout repo stores ONLY completed sets — a skipped set is
// absent from storage, so no filtering is needed here. Planned-vs-done is
// derived elsewhere.
function allSets(graph: SessionGraph): WorkoutSetLike[] {
  const out: WorkoutSetLike[] = [];
  for (const sets of graph.setsByExercise.values()) {
    for (const set of sets) out.push(set);
  }
  return out;
}

interface WorkoutSetLike {
  weightKg: number | null;
  reps: number | null;
}

/** Aggregate completed-session sets into Monday-based weekly buckets (oldest first). */
export function volumeByWeek(graphs: SessionGraph[], weekStartDay: 0 | 1 = 1): WeekBucket[] {
  const byWeek = new Map<string, WeekBucket>();
  for (const graph of graphs) {
    const localDate = graph.session.localDate;
    if (!localDate) continue;
    const key = weekStartOf(localDate, weekStartDay);
    const bucket = byWeek.get(key) ?? emptyBucket(key);
    bucket.sessions += 1;
    for (const set of allSets(graph)) {
      bucket.sets += 1;
      bucket.reps += set.reps ?? 0;
      if (set.weightKg !== null && set.reps !== null) {
        bucket.volumeKg += set.weightKg * set.reps;
      }
    }
    byWeek.set(key, bucket);
  }
  return [...byWeek.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

/** Movement-pattern training distribution over completed sets. */
export function patternDistribution(
  graphs: SessionGraph[],
  patternById: Map<string, MovementPattern | null>,
): Array<{ pattern: MovementPattern | "uncategorised"; sets: number }> {
  const counts = new Map<string, number>();
  for (const graph of graphs) {
    for (const exercise of graph.exercises) {
      const pattern = patternById.get(exercise.exerciseId) ?? null;
      const key = pattern ?? "uncategorised";
      counts.set(key, (counts.get(key) ?? 0) + (graph.setsByExercise.get(exercise.exerciseId) ?? []).length);
    }
  }
  return [...counts.entries()]
    .map(([pattern, sets]) => ({ pattern: pattern as MovementPattern | "uncategorised", sets }))
    .sort((a, b) => b.sets - a.sets);
}

/** Completed sessions per ISO date (training frequency / calendar data). */
export function sessionsByDate(graphs: SessionGraph[]): Map<string, number> {
  const byDate = new Map<string, number>();
  for (const graph of graphs) {
    const localDate = graph.session.localDate;
    if (!localDate) continue;
    byDate.set(localDate, (byDate.get(localDate) ?? 0) + 1);
  }
  return byDate;
}

/**
 * Consecutive weeks (ending at the most recent week containing a completed
 * session) with at least one completed workout. Week-based streaks only —
 * never daily guilt mechanics.
 */
export function weeklyStreak(buckets: WeekBucket[]): number {
  const active = buckets.filter((b) => b.sessions > 0);
  if (active.length === 0) return 0;
  let streak = 1;
  for (let i = active.length - 1; i > 0; i -= 1) {
    const gapMs =
      new Date(`${active[i]!.weekStart}T00:00:00Z`).getTime() -
      new Date(`${active[i - 1]!.weekStart}T00:00:00Z`).getTime();
    if (Math.round(gapMs / 86_400_000) === 7) streak += 1;
    else break;
  }
  return streak;
}

/** Period comparison between two windows; null when both are empty. */
export interface PeriodComparison {
  label: string;
  current: number;
  previous: number;
  unit: string;
}

export function comparePeriods(
  label: string,
  current: number,
  previous: number,
  unit: string,
): PeriodComparison | null {
  if (current === 0 && previous === 0) return null;
  return { label, current, previous, unit };
}

// ---------------------------------------------------------------------------
// Cardio — comparisons only ever happen WITHIN the same activity.
// ---------------------------------------------------------------------------

export interface CardioPr {
  activity: string;
  bestDistanceMeters: number | null;
  bestPaceSecPerKm: number | null;
  bestDurationMinutes: number | null;
  sessions: number;
}

/** Activity-scoped personal bests from actual cardio sessions. */
export function cardioPrs(sessions: CardioSessionRecord[]): CardioPr[] {
  const byActivity = new Map<string, CardioSessionRecord[]>();
  for (const s of sessions) {
    const list = byActivity.get(s.activity) ?? [];
    list.push(s);
    byActivity.set(s.activity, list);
  }
  const prs: CardioPr[] = [];
  for (const [activity, list] of byActivity) {
    const withDistance = list.filter((s) => s.distanceMeters !== null && s.distanceMeters > 0);
    prs.push({
      activity,
      bestDistanceMeters: withDistance.length
        ? Math.max(...withDistance.map((s) => s.distanceMeters!))
        : null,
      bestPaceSecPerKm: withDistance.length
        ? Math.min(
            ...withDistance
              .filter((s) => s.durationMinutes > 0)
              .map((s) => (s.durationMinutes * 60) / (s.distanceMeters! / 1000)),
          )
        : null,
      bestDurationMinutes: list.length ? Math.max(...list.map((s) => s.durationMinutes)) : null,
      sessions: list.length,
    });
  }
  return prs.sort((a, b) => b.sessions - a.sessions);
}

/** Pace trend (seconds per km) for ONE activity, chronological. */
export function paceTrend(
  sessions: CardioSessionRecord[],
  activity: string,
): Array<{ startedAt: string; paceSecPerKm: number; distanceMeters: number }> {
  return sessions
    .filter(
      (s) =>
        s.activity === activity &&
        s.distanceMeters !== null &&
        s.distanceMeters > 0 &&
        s.durationMinutes > 0,
    )
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((s) => ({
      startedAt: s.startedAt,
      paceSecPerKm: (s.durationMinutes * 60) / (s.distanceMeters! / 1000),
      distanceMeters: s.distanceMeters!,
    }));
}

/** Distance trend for ONE activity (meters per session, chronological). */
export function distanceTrend(
  sessions: CardioSessionRecord[],
  activity: string,
): Array<{ startedAt: string; distanceMeters: number }> {
  return sessions
    .filter((s) => s.activity === activity && s.distanceMeters !== null)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((s) => ({ startedAt: s.startedAt, distanceMeters: s.distanceMeters! }));
}

/** Cardio sessions per week (consistency across ALL activities, oldest first). */
export function cardioByWeek(sessions: CardioSessionRecord[], weekStartDay: 0 | 1 = 1): WeekBucket[] {
  const byWeek = new Map<string, WeekBucket>();
  for (const s of sessions) {
    if (!s.localDate) continue;
    const key = weekStartOf(s.localDate, weekStartDay);
    const bucket = byWeek.get(key) ?? emptyBucket(key);
    bucket.sessions += 1;
    byWeek.set(key, bucket);
  }
  return [...byWeek.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

/** Comparison between two cardio sessions — same activity only. */
export function compareCardioSessions(
  a: CardioSessionRecord,
  b: CardioSessionRecord,
): Array<PeriodComparison> {
  const out: Array<PeriodComparison> = [];
  if (a.activity !== b.activity) return out; // never compare incompatible activities
  out.push({
    label: "Duration",
    current: b.durationMinutes,
    previous: a.durationMinutes,
    unit: "min",
  });
  if (a.distanceMeters !== null && b.distanceMeters !== null && a.distanceMeters > 0 && b.distanceMeters > 0) {
    out.push({
      label: "Distance",
      current: b.distanceMeters / 1000,
      previous: a.distanceMeters / 1000,
      unit: "km",
    });
    if (b.durationMinutes > 0 && a.durationMinutes > 0) {
      out.push({
        label: "Pace",
        current: (b.durationMinutes * 60) / (b.distanceMeters / 1000),
        previous: (a.durationMinutes * 60) / (a.distanceMeters / 1000),
        unit: "s/km",
      });
    }
  }
  return out;
}
