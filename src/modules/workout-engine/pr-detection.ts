import type { PersonalRecordType } from "@/core/types/misc";
import type { WorkoutSetRecord } from "@/core/types/workout";
import type { SessionGraph } from "./types";

/**
 * Personal-record detection (Phase 2C) — conservative and honest.
 *
 * Estimated 1RM uses the Epley formula ADJUSTED for reps in reserve
 * (effective reps = reps + RIR) and is only computed when the estimate is
 * considered reliable: weighted sets with ≤ 12 effective reps. One set alone
 * can still be a first "PR" (labelled as such) — but the UI marks estimates as
 * estimates. Volume PRs compare whole-session volume per exercise. Cardio PRs
 * (longest distance/duration per activity) are handled by the cardio service.
 */

export interface PersonalRecordCandidate {
  exerciseId: string;
  type: PersonalRecordType;
  value: number;
  unit: "kg" | "lb" | "reps" | "seconds" | "meters";
  achievedAt: string;
  note: string | null;
}

export interface ExistingRecord {
  type: PersonalRecordType;
  value: number;
  /** For weightForReps the rep count the record was set at. */
  repKey?: number;
}

export interface PrContext {
  /** Existing bests for this exercise (one per type; repKey for weightForReps). */
  existing: ExistingRecord[];
  /** Number of prior sessions with logged sets for this exercise. */
  priorSessionCount: number;
}

/** Effective reps for intensity-adjusted estimation (reps + RIR, default 2). */
export function effectiveReps(reps: number, rir: number | null): number {
  return reps + (rir ?? 2);
}

/** Epley e1RM with RIR adjustment; null when the estimate is not reliable. */
export function estimateOneRepMaxKg(
  weightKg: number,
  reps: number,
  rir: number | null,
): number | null {
  if (weightKg <= 0 || reps < 1) return null;
  const eff = effectiveReps(reps, rir);
  if (eff > 12) return null; // high-rep sets are not reliable 1RM estimators
  return weightKg * (1 + eff / 30);
}

export function detectPersonalRecords(
  graph: SessionGraph,
  ctxByExercise: Map<string, PrContext>,
): PersonalRecordCandidate[] {
  const candidates: PersonalRecordCandidate[] = [];
  const achievedAt = graph.session.endedAt ?? graph.session.startedAt;

  for (const ex of graph.exercises) {
    const sets = (graph.setsByExercise.get(ex.id) ?? []).filter(
      (s) => !s.isWarmup,
    );
    if (sets.length === 0) continue;
    const ctx = ctxByExercise.get(ex.exerciseId) ?? {
      existing: [],
      priorSessionCount: 0,
    };

    // --- Estimated 1RM ---
    const bestEstimate = sets.reduce<number | null>((best, set) => {
      const est = estimateOneRepMaxKg(
        set.weightKg ?? 0,
        set.reps ?? 0,
        set.rir,
      );
      if (est !== null && (best === null || est > best)) return est;
      return best;
    }, null);
    if (bestEstimate !== null) {
      const prior = ctx.existing.find((r) => r.type === "oneRepMax");
      if (!prior && ctx.priorSessionCount === 0) {
        candidates.push({
          exerciseId: ex.exerciseId,
          type: "oneRepMax",
          value: Math.round(bestEstimate * 10) / 10,
          unit: "kg",
          achievedAt,
          note: "First logged sets for this exercise (estimate from your best set)",
        });
      } else if (prior && bestEstimate > prior.value * 1.02) {
        // ≥2% improvement — noise guard.
        candidates.push({
          exerciseId: ex.exerciseId,
          type: "oneRepMax",
          value: Math.round(bestEstimate * 10) / 10,
          unit: "kg",
          achievedAt,
          note: "Estimated from your best set (Epley, reps-in-reserve adjusted)",
        });
      }
    }

    // --- Weight × reps records ---
    for (const set of sets) {
      if ((set.weightKg ?? 0) > 0 && (set.reps ?? 0) >= 1) {
        const repKey = set.reps!;
        const prior = ctx.existing.find(
          (r) => r.type === "weightForReps" && r.repKey === repKey,
        );
        if (!prior || (set.weightKg ?? 0) > prior.value) {
          if (!prior && ctx.priorSessionCount === 0) {
            candidates.push({
              exerciseId: ex.exerciseId,
              type: "weightForReps",
              value: set.weightKg!,
              unit: "kg",
              achievedAt,
              note: `${repKey} reps — first time logging this exercise`,
            });
          } else if (prior) {
            candidates.push({
              exerciseId: ex.exerciseId,
              type: "weightForReps",
              value: set.weightKg!,
              unit: "kg",
              achievedAt,
              note: `${repKey} reps — heaviest weight so far at this rep count`,
            });
          } else {
            // No prior record but sessions exist: first RECORD (not first set).
            candidates.push({
              exerciseId: ex.exerciseId,
              type: "weightForReps",
              value: set.weightKg!,
              unit: "kg",
              achievedAt,
              note: `${repKey} reps`,
            });
          }
        }
      }
    }

    // --- Session volume record ---
    const totalVolume = sets.reduce(
      (sum, set) => sum + (set.reps ?? 0) * (set.weightKg ?? 0),
      0,
    );
    if (totalVolume > 0) {
      const prior = ctx.existing.find((r) => r.type === "volume");
      if (!prior || totalVolume > prior.value) {
        candidates.push({
          exerciseId: ex.exerciseId,
          type: "volume",
          value: Math.round(totalVolume),
          unit: "kg",
          achievedAt,
          note: prior ? "Most total volume in one session so far" : "First logged session volume",
        });
      }
    }
  }

  return candidates;
}

/** Cardio PRs: longest distance and longest duration per activity. */
export function detectCardioRecords(
  session: { activity: string; durationMinutes: number; distanceMeters: number | null },
  existing: Array<{ type: PersonalRecordType; value: number; activity?: string }>,
): PersonalRecordCandidate[] {
  const candidates: PersonalRecordCandidate[] = [];
  const distancePrior = existing.find(
    (r) => r.type === "distance" && r.activity === session.activity,
  );
  if (session.distanceMeters && (!distancePrior || session.distanceMeters > distancePrior.value)) {
    candidates.push({
      exerciseId: session.activity,
      type: "distance",
      value: session.distanceMeters,
      unit: "meters",
      achievedAt: new Date().toISOString(),
      note: `Longest ${session.activity.replace(/_/g, " ")} distance so far`,
    });
  }
  const timePrior = existing.find(
    (r) => r.type === "time" && r.activity === session.activity,
  );
  if (!timePrior || session.durationMinutes > timePrior.value) {
    candidates.push({
      exerciseId: session.activity,
      type: "time",
      value: session.durationMinutes,
      unit: "seconds",
      achievedAt: new Date().toISOString(),
      note: `Longest ${session.activity.replace(/_/g, " ")} duration so far`,
    });
  }
  return candidates;
}

/** Guard helper for set validity used by the summary service. */
export function isValidLoggedSet(set: WorkoutSetRecord): boolean {
  return (
    (set.reps !== null && set.reps > 0) ||
    (set.durationSeconds !== null && set.durationSeconds > 0) ||
    (set.distanceMeters !== null && set.distanceMeters > 0)
  );
}
