import type { PlannedExercise } from "@/core/validation/training";
import type { MovementPattern } from "@/core/types/exercise";
import type { CoverageAssessment } from "./types";

/**
 * Movement-coverage analyser (Phase 2C).
 *
 * Assesses weekly coverage ONLY over classified prescriptions and reports its
 * own limits: unclassified (muscle-fallback) exercises are counted, never
 * assumed. A push-up is NOT accepted as satisfying a pulling requirement —
 * pattern equality is the rule, muscle overlap never substitutes.
 */

/** Minimum weekly coverage expectations for a strength-oriented programme. */
export function expectedStrengthCoverage(strengthDaysPerWeek: number): {
  minimum: string[];
  coreMinimum: number;
} {
  return {
    minimum: strengthDaysPerWeek >= 1 ? ["squat", "hinge"] : [],
    // push and pull must BOTH appear (either orientation) from day 1.
    coreMinimum: strengthDaysPerWeek >= 2 ? 2 : 1,
  };
}

export function assessWeeklyCoverage(
  prescriptionsByDay: PlannedExercise[][],
  strengthDaysPerWeek: number,
): CoverageAssessment {
  const weeklyPatternCounts: Record<string, number> = {};
  let fallbackCount = 0;

  for (const day of prescriptionsByDay) {
    for (const p of day) {
      if (p.slotPattern) {
        weeklyPatternCounts[p.slotPattern] = (weeklyPatternCounts[p.slotPattern] ?? 0) + 1;
      }
      if (p.notes?.includes("closest muscle match")) {
        fallbackCount += 1;
      }
    }
  }

  const missing: string[] = [];
  const pushCovered =
    (weeklyPatternCounts["horizontal_push"] ?? 0) + (weeklyPatternCounts["vertical_push"] ?? 0);
  const pullCovered =
    (weeklyPatternCounts["horizontal_pull"] ?? 0) + (weeklyPatternCounts["vertical_pull"] ?? 0);

  if (strengthDaysPerWeek >= 1) {
    if ((weeklyPatternCounts["squat"] ?? 0) === 0) missing.push("squat");
    if ((weeklyPatternCounts["hinge"] ?? 0) === 0) missing.push("hinge");
    if (pushCovered === 0) missing.push("pushing (horizontal or vertical)");
    if (pullCovered === 0) missing.push("pulling (horizontal or vertical) — pushing alone does not cover pulling");
  }
  const coreTotal =
    (weeklyPatternCounts["anti_extension"] ?? 0) +
    (weeklyPatternCounts["anti_rotation"] ?? 0) +
    (weeklyPatternCounts["lateral_stability"] ?? 0) +
    (weeklyPatternCounts["flexion"] ?? 0);
  const { coreMinimum } = expectedStrengthCoverage(strengthDaysPerWeek);
  if (strengthDaysPerWeek >= 1 && coreTotal < coreMinimum) {
    missing.push("core stability work");
  }
  if (strengthDaysPerWeek >= 2 && (weeklyPatternCounts["lunge"] ?? 0) === 0) {
    missing.push("unilateral lower-body work");
  }

  // Excessive = same pattern far beyond useful frequency (only strength work).
  const excessive: string[] = [];
  for (const [pattern, count] of Object.entries(weeklyPatternCounts)) {
    if (count > strengthDaysPerWeek * 2 + 2) {
      excessive.push(`${pattern} (${count}×/week)`);
    }
  }

  const note =
    `Coverage is assessed over CLASSIFIED prescriptions only. ` +
    (fallbackCount > 0
      ? `${fallbackCount} slot${fallbackCount === 1 ? "" : "s"} filled by closest muscle match because no classified exercise matched — those are approximate. `
      : "") +
    `This is a movement-coverage check, not a claim of complete muscular balance.`;

  return { weeklyPatternCounts, missing, excessive, fallbackCount, note };
}

/** Pattern-level weekly workload summary used by the recovery rules. */
export function patternLoadLastWeek(
  sessions: Array<{ startedAt: string; patterns: MovementPattern[] }>,
  sinceIso: string,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const s of sessions) {
    if (s.startedAt < sinceIso) continue;
    for (const p of s.patterns) counts[p] = (counts[p] ?? 0) + 1;
  }
  return counts;
}
