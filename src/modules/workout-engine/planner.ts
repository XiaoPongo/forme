import type { ExerciseRecord } from "@/core/types/exercise";
import type { PlannedExercise } from "@/core/validation/training";
import {
  EXPERIENCE_PARAMETERS,
  GOAL_PARAMETERS,
  estimateExerciseMinutes,
  sessionExerciseBudget,
} from "./strategy";
import { selectSplit } from "./split-selector";
import { selectExerciseForSlot } from "./exercise-selector";
import { analyseHistory } from "./history-analyser";
import { assessWeeklyCoverage } from "./coverage";
import { engineExclusionReason } from "./equipment-validator";
import type {
  EngineInput,
  PlannedDay,
  ProgrammePlan,
  SlotKind,
} from "./types";

/**
 * Programme planner (Phase 2C) — the deterministic orchestrator.
 *
 * Pipeline: profile analysis → split selection → per-day slot filling →
 * prescription building → duration fitting → coverage assessment. Every
 * structural decision produces a plain-language reason. Nothing is random:
 * the only variability is a seeded, reproducible ordering so a regenerated
 * version may rotate exercise variety while staying stable within a version.
 */

const WARMUP_BY_FOCUS: Record<string, string> = {
  strength: "5 minutes of easy cardio (row, cycle, brisk walk) and 1–2 light practice sets of the first exercise.",
  conditioning: "3–5 minutes of easy movement and joint circles; start the main block one notch below target pace.",
  mobility: "2–3 minutes of gentle movement to warm the joints before the mobility work.",
};

const COOLDOWN_BY_FOCUS: Record<string, string> = {
  strength: "3–5 minutes of easy walking and light stretching of the muscles you trained. Optional — not mandatory.",
  conditioning: "3–5 minutes of easy walking to bring your breathing down; stretch if it feels good. Optional.",
  mobility: "Finish with a few slow breaths; no additional stretching needed.",
};

/** Infer an effective experience level when real history outgrew self-report. */
export function inferEffectiveExperience(
  input: EngineInput,
  totalSessions: number,
  streak: number,
): { level: keyof typeof EXPERIENCE_PARAMETERS; adapted: boolean; reason: string | null } {
  const declared = input.training.experience;
  if (declared === "beginner" && totalSessions >= 10 && streak >= 3) {
    return {
      level: "intermediate",
      adapted: true,
      reason:
        "You have completed 10+ consistent sessions since onboarding — recommendations now use the intermediate settings (more sets, slightly wider exercise pool). You can change the self-reported level any time in your profile.",
    };
  }
  return { level: declared, adapted: false, reason: null };
}

export function generateProgramme(input: EngineInput): ProgrammePlan {
  const reasons: string[] = [];
  const warnings: string[] = [];

  const goalParams = GOAL_PARAMETERS[input.training.primaryGoal];

  // ---- 1. History analysis (real history always informs the plan) ----
  const patternById = new Map<string, string | null>(
    input.catalogue.map((e) => [e.id, e.movementPattern]),
  );
  const history = analyseHistory(input.recentSessions, patternById);

  const effective = inferEffectiveExperience(input, history.totalSessions, history.consistencyStreak);
  const expParams = EXPERIENCE_PARAMETERS[effective.level];
  if (effective.reason) reasons.push(effective.reason);
  if (history.totalSessions === 0) {
    reasons.push("No training history yet — the programme starts conservatively and adapts once you log sessions.");
  } else {
    reasons.push(
      `Built from your last ${history.totalSessions} completed session${history.totalSessions === 1 ? "" : "s"}.`,
    );
  }

  // ---- 2. Split selection ----
  const splitDecision = selectSplit({ ...input.training, experience: effective.level });
  reasons.push(splitDecision.explanation);
  if (
    input.training.daysPerWeek >= 6 &&
    effective.level !== "advanced"
  ) {
    warnings.push(
      `${input.training.daysPerWeek} sessions per week is a lot — easy days are included and you can mark any day as rest without breaking the programme.`,
    );
  }

  // ---- 3. Slot filling + prescriptions ----
  const prescriptions: PlannedExercise[][] = [];
  const plannedDays: PlannedDay[] = [];
  const usedExerciseIds = new Set<string>();
  const equipmentByExerciseId = new Map<string, string[]>();

  let estimatedMinutesPerDay = 0;

  splitDecision.dayBlueprints.forEach((blueprint, dayIndex) => {
    const plyometricsUsed = { count: 0 };
    const ctx = {
      catalogue: input.catalogue,
      training: input.training,
      experienceParams: expParams,
      seed: `${input.seed}:${dayIndex}`,
      usedExerciseIds,
      plyometricsUsed,
    };

    // Duration budget for this day.
    const dominantRest =
      blueprint.kind === "conditioning" ? 0 : goalParams.compoundRestSeconds;
    const budget = sessionExerciseBudget(
      input.training.sessionDurationMinutes,
      dominantRest,
      expParams,
      blueprint.kind === "conditioning" ? "conditioning" : "primary",
    );

    // Slot priority under a tight budget: primary pattern work first, then
    // core stability, then variety. Full-body days additionally ROTATE the
    // slot order by day so weekly coverage fills even when single sessions
    // must trim (missed patterns on day 1 lead day 2).
    const rotateBy = blueprint.kind === "strength" && blueprint.focus.toLowerCase().includes("full body")
      ? dayIndex % blueprint.slots.length
      : 0;
    const rotated = [...blueprint.slots.slice(rotateBy), ...blueprint.slots.slice(0, rotateBy)];
    const priority = (kind: string): number =>
      kind === "primary" ? 0 : kind === "core" ? 1 : kind === "secondary" ? 2 : 3;
    const daySlots = [...rotated]
      .map((s, i) => ({ s, i }))
      .sort((a, b) => priority(a.s.kind) - priority(b.s.kind) || a.i - b.i)
      .slice(0, Math.max(2, budget))
      .sort((a, b) => a.i - b.i)
      .map(({ s }) => s);
    if (blueprint.slots.length > daySlots.length) {
      warnings.push(
        `Day ${dayIndex + 1} (${blueprint.name}): your ${input.training.sessionDurationMinutes}-minute budget fits ${daySlots.length} exercises — the remaining slots are dropped rather than rushing them.`,
      );
    }

    const dayPrescriptions: PlannedExercise[] = [];
    const filledSlots: PlannedDay["slots"] = [];

    daySlots.forEach((slotDef) => {
      if (slotDef.kind === "conditioning") {
        const outcome = selectCardioExercise(input, ctx, slotDef.pattern);
        if (outcome.exercise) {
          usedExerciseIds.add(outcome.exercise.id);
          equipmentByExerciseId.set(outcome.exercise.id, outcome.exercise.equipmentSlugs.map((s) => s));
          dayPrescriptions.push({
            exerciseId: outcome.exercise.id,
            orderIndex: dayPrescriptions.length,
            targetSets: 1,
            targetReps: null,
            targetRestSeconds: 60,
            targetRir: null,
            loadGuidance: null,
            progressionRule: "duration",
            prescriptionType: "cardio",
            cardio: {
              activityHint: outcome.exercise.name,
              targetMinutes: input.training.sessionDurationMinutes - expParams.warmupMinutes - expParams.cooldownMinutes,
              targetDistanceMeters: null,
              intensityNote: "Steady effort you could hold while speaking short sentences.",
            },
            slotPattern: slotDef.pattern,
            slotLabel: slotDef.label,
            notes: outcome.note,
          });
          filledSlots.push(slotDef);
        } else {
          warnings.push(`Day ${dayIndex + 1}: no cardio exercise matched your equipment — pick any steady activity you enjoy (walking counts).`);
        }
        return;
      }

      if (slotDef.kind === "mobility") {
        const outcome = selectMobilityExercise(input, ctx, slotDef.pattern);
        if (outcome.exercise) {
          usedExerciseIds.add(outcome.exercise.id);
          dayPrescriptions.push({
            exerciseId: outcome.exercise.id,
            orderIndex: dayPrescriptions.length,
            targetSets: 2,
            targetReps: "30-60s hold",
            targetRestSeconds: 30,
            targetRir: null,
            loadGuidance: null,
            progressionRule: "duration",
            prescriptionType: "mobility",
            slotPattern: slotDef.pattern,
            slotLabel: slotDef.label,
            notes: outcome.note,
          });
          filledSlots.push(slotDef);
        }
        return;
      }

      // Strength slot.
      const outcome = selectExerciseForSlot(slotDef, ctx);
      if (!outcome.exercise) {
        if (outcome.note) warnings.push(`Day ${dayIndex + 1} (${blueprint.name}): ${outcome.note}`);
        return;
      }
      usedExerciseIds.add(outcome.exercise.id);
      equipmentByExerciseId.set(
        outcome.exercise.id,
        outcome.exercise.equipmentSlugs.map((s) => s),
      );

      const kind: SlotKind = slotDef.kind;
      const sets =
        kind === "primary"
          ? expParams.setsPrimary
          : kind === "secondary"
            ? expParams.setsSecondary
            : expParams.setsCore;
      const reps =
        kind === "core"
          ? goalParams.coreReps
          : kind === "secondary"
            ? goalParams.isolationReps
            : goalParams.compoundReps;
      const rest =
        kind === "core"
          ? goalParams.coreRestSeconds
          : kind === "secondary"
            ? goalParams.isolationRestSeconds
            : goalParams.compoundRestSeconds;

      dayPrescriptions.push({
        exerciseId: outcome.exercise.id,
        orderIndex: dayPrescriptions.length,
        targetSets: sets,
        targetReps: reps,
        targetRestSeconds: rest,
        targetRir: goalParams.targetRir + (input.training.limitationNote ? 1 : 0),
        loadGuidance: outcome.loadGuidanceOverride ?? goalParams.loadGuidance,
        progressionRule: "double_progression",
        prescriptionType: "strength",
        slotPattern: outcome.basis === "pattern" ? slotDef.pattern : null,
        slotLabel: slotDef.label,
        notes: [
          outcome.note,
          input.training.limitationNote
            ? "Extra reps-in-reserve allowed due to your stated limitations — stay conservative."
            : null,
        ]
          .filter(Boolean)
          .join(" ") || null,
      });
      filledSlots.push(slotDef);
    });

    const dayEstimated = dayPrescriptions.reduce((sum, p) => {
      if (p.cardio) return sum + p.cardio.targetMinutes;
      return sum + estimateExerciseMinutes(p.targetSets, p.targetRestSeconds);
    }, expParams.warmupMinutes + expParams.cooldownMinutes);

    plannedDays.push({
      dayIndex,
      name: blueprint.name,
      focus: blueprint.focus,
      slots: filledSlots,
      estimatedMinutes: dayEstimated,
      warmup: warmupGuidanceFor(blueprint.focus),
      cooldown: cooldownGuidanceFor(blueprint.focus),
    });

    estimatedMinutesPerDay = Math.max(estimatedMinutesPerDay, dayEstimated);
    prescriptions.push(dayPrescriptions);
  });

  // ---- 4. Coverage ----
  const strengthDays = splitDecision.dayBlueprints.filter((d) => d.kind === "strength").length;
  const coverage = assessWeeklyCoverage(prescriptions, strengthDays);
  if (coverage.missing.length > 0) {
    warnings.push(`Weekly coverage gaps: ${coverage.missing.join("; ")}.`);
  }
  if (coverage.excessive.length > 0) {
    warnings.push(`Very high weekly frequency on: ${coverage.excessive.join(", ")}.`);
  }
  reasons.push(coverage.note);

  // ---- 5. Safety notes ----
  for (const day of prescriptions) {
    for (const p of day) {
      const ex = input.catalogue.find((e) => e.id === p.exerciseId);
      if (!ex) continue;
      const reason = engineExclusionReason(ex, input.training.equipmentIds, p.slotPattern ?? "cardio");
      if (reason) {
        warnings.push(`${ex.name}: ${reason}.`);
      }
    }
  }

  return {
    split: splitDecision.split,
    splitExplanation: splitDecision.explanation,
    days: plannedDays,
    coverage,
    prescriptions,
    reasons,
    warnings,
    estimatedMinutesPerDay,
  };
}

/** Deterministic warm-up guidance per day focus. */
export function warmupGuidanceFor(focus: string): string {
  if (focus.toLowerCase().includes("conditioning")) return WARMUP_BY_FOCUS.conditioning!;
  if (focus.toLowerCase().includes("mobility")) return WARMUP_BY_FOCUS.mobility!;
  return WARMUP_BY_FOCUS.strength!;
}

/** Deterministic cool-down guidance per day focus. */
export function cooldownGuidanceFor(focus: string): string {
  if (focus.toLowerCase().includes("conditioning")) return COOLDOWN_BY_FOCUS.conditioning!;
  if (focus.toLowerCase().includes("mobility")) return COOLDOWN_BY_FOCUS.mobility!;
  return COOLDOWN_BY_FOCUS.strength!;
}

function selectCardioExercise(
  input: EngineInput,
  ctx: Parameters<typeof selectExerciseForSlot>[1],
  pattern: Parameters<typeof engineExclusionReason>[2],
): { exercise: ExerciseRecord | null; note: string | null } {
  void pattern;
  const cardioPool = input.catalogue.filter((ex) => {
    if (ex.isDeprecated || ex.category !== "cardio") return false;
    if (ctx.training.avoidExerciseIds.includes(ex.id)) return false;
    return engineExclusionReason(ex, ctx.training.equipmentIds, "cardio") === "";
  });
  // Prefer a match; bodyweight cardio (walking/running/etc.) is always there.
  const ranked = cardioPool.slice().sort((a, b) => {
    const aUsed = ctx.usedExerciseIds.has(a.id) ? 1 : 0;
    const bUsed = ctx.usedExerciseIds.has(b.id) ? 1 : 0;
    if (aUsed !== bUsed) return aUsed - bUsed;
    return a.name.localeCompare(b.name);
  });
  if (ranked.length === 0) {
    return { exercise: null, note: "no cardio exercise available" };
  }
  return { exercise: ranked[0]!, note: null };
}

function selectMobilityExercise(
  input: EngineInput,
  ctx: Parameters<typeof selectExerciseForSlot>[1],
  pattern: Parameters<typeof engineExclusionReason>[2],
): { exercise: ExerciseRecord | null; note: string | null } {
  const pool = input.catalogue.filter((ex) => {
    if (ex.isDeprecated) return false;
    const isMobilityCategory = ex.category === "mobility" || ex.category === "stretching";
    if (!isMobilityCategory) return false;
    if (pattern && ex.movementPattern !== pattern) return false;
    if (ctx.training.avoidExerciseIds.includes(ex.id)) return false;
    return engineExclusionReason(ex, ctx.training.equipmentIds, pattern) === "";
  });
  const ranked = pool.slice().sort((a, b) => {
    const aUsed = ctx.usedExerciseIds.has(a.id) ? 1 : 0;
    const bUsed = ctx.usedExerciseIds.has(b.id) ? 1 : 0;
    if (aUsed !== bUsed) return aUsed - bUsed;
    return a.name.localeCompare(b.name);
  });
  if (ranked.length === 0) {
    // Relax the pattern requirement — any mobility work is acceptable.
    const relaxed = input.catalogue.filter(
      (ex) =>
        !ex.isDeprecated &&
        (ex.category === "mobility" || ex.category === "stretching") &&
        engineExclusionReason(ex, ctx.training.equipmentIds, "mobility") === "" &&
        !ctx.usedExerciseIds.has(ex.id),
    );
    if (relaxed.length > 0) return { exercise: relaxed[0]!, note: null };
    return { exercise: null, note: "no mobility exercise available" };
  }
  return { exercise: ranked[0]!, note: null };
}
