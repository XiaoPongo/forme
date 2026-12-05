import type { ExerciseRecord } from "@/core/types/exercise";
import type { MovementPattern } from "@/core/types/exercise";
import type { TrainingProfileRecord } from "@/core/types/training";
import type { ExperienceParameters } from "./strategy";
import type { PatternSlot } from "./types";
import { engineExclusionReason, isOlympicLift, isPlyometric } from "./equipment-validator";
import { muscleGroup } from "@/core/domain/muscle-taxonomy";

/**
 * Exercise selector (Phase 2C).
 *
 * Deterministic, explainable slot filling:
 * 1. Pool = strength exercises with the slot's CURATED pattern, safe for the
 *    inventory, difficulty-appropriate, not explicitly avoided.
 * 2. Preferences boost candidates; dislikes are only used as a last resort
 *    (with a note). Olympic lifts are never selected; plyometrics are capped.
 * 3. Variety: candidates already used elsewhere this week are deprioritised,
 *    and a seeded shuffle makes one programme version stable while different
 *    versions vary — without ever randomising the STRUCTURE.
 * 4. No classified candidate → honest muscle-family fallback (labelled in the
 *    prescription); no muscle match either → the slot stays unfilled with a
 *    warning. Nothing is invented.
 */

export interface SelectionContext {
  catalogue: ExerciseRecord[];
  training: Pick<
    TrainingProfileRecord,
    "equipmentIds" | "avoidPatterns" | "avoidExerciseIds" | "dislikedExerciseIds" | "preferredExerciseIds" | "experience"
  >;
  experienceParams: ExperienceParameters;
  /** Seed for reproducible ordering. */
  seed: string;
  /** Exercises already prescribed this week (deprioritised for variety). */
  usedExerciseIds: Set<string>;
  plyometricsUsed: { count: number };
}

export interface SelectionOutcome {
  exercise: ExerciseRecord | null;
  /** How the slot was filled — recorded in the prescription notes / UI. */
  basis: "pattern" | "muscle_fallback" | "unfilled";
  note: string | null;
  loadGuidanceOverride: string | null;
}

/** Small deterministic string hash → uint32. */
function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic shuffle (mulberry32) — stable for a given seed. */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const arr = [...items];
  let state = hashSeed(seed) || 1;
  const next = () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

function difficultyAllowed(
  exercise: ExerciseRecord,
  allowed: ExperienceParameters["allowedDifficulty"],
): boolean {
  return allowed.has(exercise.difficulty);
}

function scoreCandidate(
  exercise: ExerciseRecord,
  slot: PatternSlot,
  ctx: SelectionContext,
): number {
  let score = 0;
  // Preferred exercises get a strong boost when eligible.
  if (ctx.training.preferredExerciseIds.includes(exercise.id)) score += 100;
  // Compound bias for primary slots (movement quality first).
  if (slot.kind === "primary" && exercise.mechanic === "compound") score += 10;
  if (slot.kind === "secondary" && exercise.mechanic === "isolation") score += 6;
  // Muscle focus alignment (isolation hints).
  const overlap = exercise.primaryMuscles.filter((m) =>
    slot.muscleFocus.includes(m) || muscleGroup(m) && slot.muscleFocus.includes(muscleGroup(m)),
  ).length;
  score += overlap * 4;
  // Equipment simplicity: fewer requirements = more robust selection.
  score -= exercise.equipmentSlugs.length * 2;
  // Light variety penalty for repeats within the same week.
  if (ctx.usedExerciseIds.has(exercise.id)) score -= 25;
  return score;
}

export function selectExerciseForSlot(
  slot: PatternSlot,
  ctx: SelectionContext,
): SelectionOutcome {
  if (ctx.training.avoidPatterns.includes(slot.pattern)) {
    return {
      exercise: null,
      basis: "unfilled",
      note: `You asked to avoid the ${slot.label} pattern — slot left open.`,
      loadGuidanceOverride: null,
    };
  }

  const candidates = ctx.catalogue.filter((ex) => {
    if (ex.isDeprecated) return false;
    if (ex.movementPattern !== slot.pattern) return false;
    if (isOlympicLift(ex)) return false;
    if (isPlyometric(ex)) {
      if (ctx.experienceParams.plyometricsPerSession === 0) return false;
    }
    if (ctx.training.avoidExerciseIds.includes(ex.id)) return false;
    if (!difficultyAllowed(ex, ctx.experienceParams.allowedDifficulty)) return false;
    return engineExclusionReason(ex, ctx.training.equipmentIds, slot.pattern) === "";
  });

  const plyoCap = ctx.experienceParams.plyometricsPerSession;
  const eligible = candidates.filter((ex) => {
    if (isPlyometric(ex)) {
      return ctx.plyometricsUsed.count < plyoCap;
    }
    return true;
  });

  if (eligible.length > 0) {
    // Disliked exercises are a LAST resort: preferred pool first, then the
    // disliked remainder with an explicit note.
    const preferredPool = eligible.filter(
      (ex) => !ctx.training.dislikedExerciseIds.includes(ex.id),
    );
    const pool = preferredPool.length > 0 ? preferredPool : eligible;
    const usedDisliked = preferredPool.length === 0;
    const ranked = seededShuffle(pool, `${ctx.seed}:${slot.pattern}:${slot.kind}:${slot.label}`)
      .map((ex) => ({ ex, score: scoreCandidate(ex, slot, ctx) }))
      .sort((a, b) => b.score - a.score);
    const chosen = ranked[0]!.ex;
    const plyo = isPlyometric(chosen);
    if (plyo) ctx.plyometricsUsed.count += 1;
    const improvised = chosen.equipmentSlugs.some((s) =>
      ["household", "backpack", "water_bottles"].includes(s),
    );
    return {
      exercise: chosen,
      basis: "pattern",
      note: usedDisliked
        ? "You marked this exercise as disliked — nothing else matching the pattern and equipment was available."
        : null,
      loadGuidanceOverride: improvised ? "light (improvised load — keep it conservative)" : null,
    };
  }

  // Muscle-family fallback — honest and labelled; never claims pattern parity.
  const fallbackPool = ctx.catalogue.filter((ex) => {
    if (ex.isDeprecated || ex.category !== "strength") return false;
    if (isOlympicLift(ex)) return false;
    if (ctx.training.avoidExerciseIds.includes(ex.id)) return false;
    if (!difficultyAllowed(ex, ctx.experienceParams.allowedDifficulty)) return false;
    return engineExclusionReason(ex, ctx.training.equipmentIds, slot.pattern) === "";
  });
  const scored = seededShuffle(fallbackPool, `${ctx.seed}:fallback:${slot.pattern}`)
    .map((ex) => ({
      ex,
      score:
        ex.primaryMuscles.filter((m) => slot.muscleFocus.includes(muscleGroup(m))).length * 10 +
        ex.primaryMuscles.filter((m) => slot.muscleFocus.includes(m)).length * 20,
    }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length > 0) {
    return {
      exercise: scored[0]!.ex,
      basis: "muscle_fallback",
      note: `No classified ${slot.label} exercise matched your equipment — closest muscle match used. Coverage for this slot is approximate.`,
      loadGuidanceOverride: null,
    };
  }

  return {
    exercise: null,
    basis: "unfilled",
    note: `No suitable exercise found for ${slot.label} with your current equipment and restrictions.`,
    loadGuidanceOverride: null,
  };
}

/** Alternatives for the substitution UI (same rules, ranked with reasons). */
export interface SubstitutionCandidate {
  exercise: ExerciseRecord;
  reason: string;
}

export function findSubstitutions(
  exercise: ExerciseRecord,
  ctx: SelectionContext,
  limit = 6,
): { candidates: SubstitutionCandidate[]; explanation: string | null } {
  const pattern: MovementPattern | null = exercise.movementPattern;
  const sameMuscleGroup = new Set(exercise.primaryMuscles.map((m) => muscleGroup(m)));

  const pool = ctx.catalogue.filter((ex) => {
    if (ex.id === exercise.id || ex.isDeprecated) return false;
    if (isOlympicLift(ex)) return false;
    if (ctx.training.avoidExerciseIds.includes(ex.id)) return false;
    if (!difficultyAllowed(ex, ctx.experienceParams.allowedDifficulty)) return false;
    return engineExclusionReason(ex, ctx.training.equipmentIds, pattern ?? "cardio") === "";
  });

  const patternMatches = pattern
    ? pool.filter((ex) => ex.movementPattern === pattern)
    : [];
  const muscleMatches = pool.filter((ex) => {
    if (patternMatches.includes(ex)) return false;
    const groups = new Set(ex.primaryMuscles.map((m) => muscleGroup(m)));
    return [...sameMuscleGroup].some((g) => groups.has(g));
  });

  const ranked = seededShuffle([...patternMatches, ...muscleMatches], `${ctx.seed}:sub:${exercise.id}`)
    .map((ex) => {
      const isPattern = ex.movementPattern === pattern && pattern !== null;
      const sharedMuscles = ex.primaryMuscles.filter((m) => exercise.primaryMuscles.includes(m));
      const reason = isPattern
        ? `Same movement pattern (${pattern})` +
          (sharedMuscles.length > 0 ? `, similar muscles (${sharedMuscles.map((m) => m.replace(/_/g, " ")).slice(0, 2).join(", ")})` : "")
        : `Similar muscle groups (${[...sameMuscleGroup].join(", ") || "n/a"}) — pattern unclassified for both exercises`;
      return { exercise: ex, reason };
    })
    .sort((a, b) => (a.reason.startsWith("Same") ? -1 : 1) - (b.reason.startsWith("Same") ? -1 : 1))
    .slice(0, limit);

  const explanation =
    patternMatches.length === 0 && muscleMatches.length === 0
      ? "No suitable replacement exists with your current equipment, restrictions and difficulty — keep the exercise, add equipment, or relax a restriction."
      : null;
  return { candidates: ranked, explanation };
}
