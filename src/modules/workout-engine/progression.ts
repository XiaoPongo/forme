import type { PlannedExercise } from "@/core/validation/training";
import { loadIncrementKg } from "./strategy";
import { allSetsAtTopOfRange, parseRepTarget, type HistorySummary } from "./history-analyser";
import type { ProgressionRecommendation } from "./types";

/**
 * Progression engine (Phase 2C) — explainable, conservative.
 *
 * Double progression: when the user consistently completes the TOP of the
 * prescribed rep range at the intended effort (RIR at/below target), a
 * sensible next step is recommended — load increase only where the equipment
 * realistically supports it; bodyweight work progresses via reps, duration
 * or a harder variation suggestion. The reasoning is always recorded.
 *
 * No automatic load changes are WRITTEN anywhere: the engine produces
 * recommendations; the user (or the next generated version) applies them.
 */

interface PrescriptionContext {
  prescription: PlannedExercise;
  dayIndex: number;
  prescriptionIndex: number;
  exerciseEquipmentIds: string[];
}

function topOfRangeHit(summary: HistorySummary["byExercise"] extends Map<string, infer V> ? V : never, target: string | null): boolean {
  const last = summary.sessions[0];
  if (!last) return false;
  return allSetsAtTopOfRange(last.sets, target) === true;
}

export function recommendProgression(
  prescriptionsByDay: PlannedExercise[][],
  history: HistorySummary,
  equipmentByExerciseId: Map<string, string[]>,
): ProgressionRecommendation[] {
  const recommendations: ProgressionRecommendation[] = [];

  prescriptionsByDay.forEach((day, dayIndex) => {
    day.forEach((prescription, prescriptionIndex) => {
      if (prescription.prescriptionType !== "strength") {
        recommendations.push(
          ...cardioMobilityProgression(prescription, dayIndex, prescriptionIndex, history),
        );
        return;
      }
      const summary = history.byExercise.get(prescription.exerciseId);
      if (!summary || summary.sessions.length === 0) {
        return; // no history yet — first session just collects data
      }
      const ctx: PrescriptionContext = {
        prescription,
        dayIndex,
        prescriptionIndex,
        exerciseEquipmentIds: equipmentByExerciseId.get(prescription.exerciseId) ?? [],
      };
      recommendations.push(...doubleProgression(ctx, summary));
    });
  });

  return recommendations;
}

function doubleProgression(
  ctx: PrescriptionContext,
  summary: HistorySummary["byExercise"] extends Map<string, infer V> ? V : never,
): ProgressionRecommendation[] {
  const { prescription } = ctx;
  const target = prescription.targetReps;
  const range = parseRepTarget(target);
  const lastSession = summary.sessions[0];

  if (!lastSession || !range) {
    // Non-rep targets (time/holds) → duration guidance.
    return [];
  }

  const hitTop = topOfRangeHit(summary, target);
  const lastSetsWithReps = lastSession.sets.filter((s) => s.reps !== null);

  // Under-shooting: hold with a supportive reason.
  const belowMin = lastSetsWithReps.length > 0 && lastSetsWithReps.every((s) => (s.reps ?? 0) < range.min);
  if (belowMin) {
    return [
      {
        exerciseId: prescription.exerciseId,
        prescriptionIndex: ctx.prescriptionIndex,
        dayIndex: ctx.dayIndex,
        rule: prescription.progressionRule,
        action: "hold",
        detail: `Keep ${target} reps`,
        reason: `Last time you reached below the target range (${target}). Stay at this level until every set lands in range${prescription.targetRir !== null && prescription.targetRir !== undefined ? ` with about ${prescription.targetRir} reps in reserve` : ""}.`,
      },
    ];
  }

  if (!hitTop) return [];

  // Top of range reached — recommend the next step by equipment reality.
  const weighted = lastSession.sets.some((s) => (s.weightKg ?? 0) > 0);
  const increment = loadIncrementKg(ctx.exerciseEquipmentIds);
  const isBodyweight =
    lastSession.sets.every((s) => (s.weightKg ?? 0) === 0) ||
    ctx.exerciseEquipmentIds.every((id) => id === "eq:bodyweight");

  if (weighted && increment > 0) {
    return [
      {
        exerciseId: prescription.exerciseId,
        prescriptionIndex: ctx.prescriptionIndex,
        dayIndex: ctx.dayIndex,
        rule: "double_progression",
        action: "increase_load",
        detail: `+${increment} kg`,
        reason: `You completed all prescribed sets at the top of ${target}. Add ${increment} kg and rebuild within the range.`,
      },
    ];
  }

  if (isBodyweight || increment === 0) {
    // Reps progress within an extended range, then a harder variation.
    const nextMin = range.max + 1;
    return [
      {
        exerciseId: prescription.exerciseId,
        prescriptionIndex: ctx.prescriptionIndex,
        dayIndex: ctx.dayIndex,
        rule: prescription.progressionRule,
        action: nextMin - range.min <= 6 ? "increase_reps" : "advance_variation",
        detail: nextMin - range.min <= 6 ? `${range.min}-${range.max} → ${range.min}-${nextMin}` : "harder variation",
        reason:
          nextMin - range.min <= 6
            ? `All sets at the top of ${target} with your bodyweight as the load — extend the range to ${range.min}-${nextMin}.`
            : "Bodyweight sets are consistently at the top of the range — consider a harder variation of this movement (the substitution panel suggests one) rather than adding external load.",
      },
    ];
  }

  return [];
}

function cardioMobilityProgression(
  prescription: PlannedExercise,
  dayIndex: number,
  prescriptionIndex: number,
  history: HistorySummary,
): ProgressionRecommendation[] {
  const cardio = prescription.cardio;
  if (!cardio) return [];
  // Look at the most recent matching cardio block from history by session name
  // is not reliable here — duration/distance progressions use the prescription
  // itself and last-session context when available.
  void history;
  return [
    {
      exerciseId: prescription.exerciseId,
      prescriptionIndex,
      dayIndex,
      rule: prescription.progressionRule,
      action: prescription.progressionRule === "distance" ? "increase_distance" : "increase_duration",
      detail: `${cardio.targetMinutes} min${cardio.targetDistanceMeters ? ` / ${(cardio.targetDistanceMeters / 1000).toFixed(1)} km` : ""}`,
      reason: `Conditioning block: hold the target until it feels controlled (effort ≤ 6/10), then extend by ~5 minutes or 10% distance.`,
    },
  ];
}
