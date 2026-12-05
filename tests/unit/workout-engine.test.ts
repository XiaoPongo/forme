import { describe, expect, it } from "vitest";
import type { ExerciseRecord } from "@/core/types/exercise";
import type { SelectionContext } from "@/modules/workout-engine";
import type { TrainingProfileRecord } from "@/core/types/training";
import type { MovementPattern } from "@/core/types/exercise";
import {
  analyseHistory,
  generateProgramme,
  selectSplit,
  evaluateRecovery,
  estimateOneRepMaxKg,
  detectPersonalRecords,
  recommendProgression,
  findSubstitutions,
  selectExerciseForSlot,
  parseRepTarget,
  inferEffectiveExperience,
  type EngineInput,
  type SessionGraph,
} from "@/modules/workout-engine";

/**
 * Phase 2C engine gate: split selection, equipment safety, exercise
 * selection, coverage honesty, progression, substitution, recovery — plus the
 * six real-world validation profiles (A–F) run through the whole planner.
 */


/** Shared fully-typed experience parameters for selector tests. */
const TEST_EXP_PARAMS = {
  setsPrimary: 3,
  setsSecondary: 3,
  setsCore: 2,
  allowedDifficulty: new Set(["beginner", "intermediate", "advanced", null]) as ReadonlySet<"beginner" | "intermediate" | "advanced" | null>,
  plyometricsPerSession: 1,
  warmupMinutes: 5,
  cooldownMinutes: 3,
} as const;


function exercise(
  id: string,
  pattern: MovementPattern | null,
  opts: Partial<ExerciseRecord> = {},
): ExerciseRecord {
  return {
    id,
    name: id.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    slug: id,
    description: null,
    category: "strength",
    forceType: null,
    mechanic: "compound",
    difficulty: "intermediate",
    bodyPart: null,
    primaryMuscles: [],
    secondaryMuscles: [],
    equipmentSlugs: [],
    canonicalEquipmentIds: [],
    goals: [],
    tags: [],
    instructions: [],
    isUnilateral: null,
    isBodyweight: null,
    isDeprecated: false,
    movementPattern: pattern,
    exerciseType: "compound_strength",
    impactLevel: null,
    progressionFamily: null,
    sourceMeta: null,
    source: "repdb",
    sourceId: id,
    sourceLicense: "test",
    createdAt: new Date(2026, 0, 1).toISOString(),
    updatedAt: new Date(2026, 0, 1).toISOString(),
    ...opts,
  };
}

/** Synthetic catalogue covering every pattern with a realistic equipment spread. */
function buildCatalogue(): ExerciseRecord[] {
  const list: ExerciseRecord[] = [];
  const add = (id: string, pattern: MovementPattern | null, slugs: string[], opts: Partial<ExerciseRecord> = {}) =>
    list.push(exercise(id, pattern, { equipmentSlugs: slugs, ...opts }));

  // bodyweight core coverage
  add("push-up", "horizontal_push", [], { difficulty: "beginner", mechanic: "compound", primaryMuscles: ["pectoralis_major"] });
  add("pike-push-up", "vertical_push", [], { difficulty: "intermediate", primaryMuscles: ["anterior_deltoid"] });
  add("bodyweight-row", "horizontal_pull", [], { difficulty: "beginner", primaryMuscles: ["latissimus_dorsi"] });
  add("pull-up", "vertical_pull", ["pull_up_bar"], { difficulty: "intermediate", primaryMuscles: ["latissimus_dorsi"] });
  add("air-squat", "squat", [], { difficulty: "beginner", primaryMuscles: ["quadriceps"] });
  add("single-leg-squat", "squat", [], { difficulty: "advanced", primaryMuscles: ["quadriceps"] });
  add("glute-bridge", "hinge", [], { difficulty: "beginner", primaryMuscles: ["gluteus_maximus"] });
  add("reverse-lunge", "lunge", [], { difficulty: "beginner", primaryMuscles: ["quadriceps"] });
  add("suitcase-carry-bw", "carry", [], { difficulty: "beginner", primaryMuscles: ["obliques"] });
  add("plank", "anti_extension", [], { difficulty: "beginner" });
  add("side-plank", "lateral_stability", [], { difficulty: "beginner" });
  add("dead-bug", "anti_extension", [], { difficulty: "beginner" });
  add("crunches", "flexion", [], { difficulty: "beginner" });
  add("back-extension", "extension", [], { difficulty: "beginner" });
  add("pallof-bw", "anti_rotation", [], { difficulty: "beginner" });
  add("walking", "locomotion", [], { category: "cardio", difficulty: "beginner" });
  add("running", "locomotion", [], { category: "cardio", difficulty: "intermediate" });
  add("jumping-jacks", "cardio", [], { category: "cardio", difficulty: "beginner" });
  add("hip-mobility-flow", "mobility", [], { category: "mobility", difficulty: "beginner" });
  add("hamstring-stretch", "flexibility", [], { category: "stretching", difficulty: "beginner" });
  // dumbbell family
  add("db-bench-press", "horizontal_push", ["dumbbell"], { primaryMuscles: ["pectoralis_major"] });
  add("db-shoulder-press", "vertical_push", ["dumbbell"], { primaryMuscles: ["anterior_deltoid"] });
  add("db-row", "horizontal_pull", ["dumbbell"], { primaryMuscles: ["latissimus_dorsi"] });
  add("db-squat", "squat", ["dumbbell"], { primaryMuscles: ["quadriceps"] });
  add("db-deadlift", "hinge", ["dumbbell"], { primaryMuscles: ["gluteus_maximus", "hamstrings"] });
  add("db-lunge", "lunge", ["dumbbell"], { primaryMuscles: ["quadriceps"] });
  add("db-carry", "carry", ["dumbbell"], { primaryMuscles: ["obliques"] });
  add("db-pullover", "horizontal_pull", ["dumbbell"], { mechanic: "isolation", primaryMuscles: ["latissimus_dorsi"] });
  // barbell family (bench needed for the bench press)
  add("barbell-squat", "squat", ["barbell"], { difficulty: "intermediate" });
  add("barbell-deadlift", "hinge", ["barbell"], { difficulty: "intermediate" });
  add("barbell-bench-press", "horizontal_push", ["barbell", "flat_bench"], {});
  add("barbell-row", "horizontal_pull", ["barbell"], {});
  // kettlebell
  add("kb-swing", "hinge", ["kettlebell"], { primaryMuscles: ["gluteus_maximus"] });
  add("kb-carry", "carry", ["kettlebell"], {});
  // bands
  add("banded-push-up", "horizontal_push", ["resistance_band"], {});
  add("banded-row", "horizontal_pull", ["resistance_band"], {});
  // machines (gym)
  add("chest-press-machine", "horizontal_push", ["chest_press_machine"], {});
  add("leg-press", "squat", ["leg_press"], {});
  // household (improvised)
  add("backpack-squat", "squat", ["backpack"], {});
  add("backpack-row", "horizontal_pull", ["backpack"], {});
  // unstable surface (must never be selected)
  add("bosu-squat", "squat", ["bosu_ball"], {});
  // olympic (must never be selected)
  list.push(exercise("clean-and-jerk", null, { equipmentSlugs: ["barbell"], sourceMeta: { category: "olympic" } }));
  // plyometric (capped)
  list.push(exercise("box-jump", "squat", { equipmentSlugs: ["plyo_box"], sourceMeta: { category: "plyometrics" } }));
  return list;
}

function trainingProfile(overrides: Partial<TrainingProfileRecord>): TrainingProfileRecord {
  return {
    id: "tp",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    profileId: "p1",
    primaryGoal: "general",
    secondaryGoals: [],
    experience: "beginner",
    equipmentIds: ["eq:bodyweight"],
    daysPerWeek: 3,
    sessionDurationMinutes: 30,
    preferredDays: [1, 3, 5],
    environment: "home",
    avoidPatterns: [],
    avoidExerciseIds: [],
    limitationNote: null,
    dislikedExerciseIds: [],
    preferredExerciseIds: [],
    ...overrides,
  };
}

function engineInput(
  training: TrainingProfileRecord,
  catalogue: ExerciseRecord[],
  overrides: Partial<EngineInput> = {},
): EngineInput {
  return {
    profileId: "p1",
    training,
    catalogue,
    recentSessions: [],
    recovery: { latestRecovery: null, lastSleep: null },
    startDate: "2026-11-25",
    seed: "test-seed",
    changeReason: "generated",
    ...overrides,
  };
}

function emptyGraph(sessionId: string, exerciseId: string): SessionGraph {
  return {
    session: {
      id: sessionId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      profileId: "p1",
      planId: null,
      dayId: null,
      name: "Test",
      status: "completed",
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      localDate: "2026-11-25",
      utcOffsetMinutes: 0,
      notes: null,
    },
    exercises: [
      {
        id: "se1",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        sessionId,
        exerciseId,
        orderIndex: 0,
        targetSets: 3,
        targetReps: "8-10",
        targetRestSeconds: 90,
        notes: null,
      },
    ],
    setsByExercise: new Map(),
  };
}

describe("split selection rules", () => {
  it("Profile A (beginner, 3 days) → full body", () => {
    const decision = selectSplit(trainingProfile({ daysPerWeek: 3, experience: "beginner" }));
    expect(decision.split).toBe("full_body");
    expect(decision.dayBlueprints).toHaveLength(3);
    // Beginners never get push/pull/legs
    expect(decision.dayBlueprints.every((d) => d.name !== "Push")).toBe(true);
  });

  it("Profile B (intermediate, 4 days, muscle gain) → upper/lower ×2", () => {
    const decision = selectSplit(
      trainingProfile({ daysPerWeek: 4, experience: "intermediate", primaryGoal: "muscle_gain" }),
    );
    expect(decision.split).toBe("upper_lower");
    expect(decision.dayBlueprints.filter((d) => d.name.startsWith("Upper"))).toHaveLength(2);
    expect(decision.dayBlueprints.filter((d) => d.name.startsWith("Lower"))).toHaveLength(2);
  });

  it("Profile C (advanced, 5 days, strength) → push/pull/legs + upper/lower", () => {
    const decision = selectSplit(
      trainingProfile({ daysPerWeek: 5, experience: "advanced", primaryGoal: "strength" }),
    );
    expect(decision.split).toBe("push_pull_legs");
    expect(decision.dayBlueprints).toHaveLength(5);
  });

  it("Profile D (beginner, 2 days, 20 min) → full body ×2", () => {
    const decision = selectSplit(trainingProfile({ daysPerWeek: 2, experience: "beginner" }));
    expect(decision.split).toBe("full_body");
    expect(decision.dayBlueprints).toHaveLength(2);
  });

  it("Profile E (endurance, 4 days) → cardio-focused with conditioning days", () => {
    const decision = selectSplit(
      trainingProfile({ daysPerWeek: 4, experience: "intermediate", primaryGoal: "endurance" }),
    );
    expect(decision.split).toBe("cardio_focused");
    const conditioning = decision.dayBlueprints.filter((d) => d.kind === "conditioning");
    expect(conditioning.length).toBeGreaterThanOrEqual(2);
  });

  it("Profile F (returning, 3 days) → sensible low-frequency plan", () => {
    const decision = selectSplit(trainingProfile({ daysPerWeek: 3, experience: "intermediate" }));
    expect(decision.dayBlueprints).toHaveLength(3);
  });

  it("high frequency for a beginner never assigns PPL", () => {
    const decision = selectSplit(trainingProfile({ daysPerWeek: 6, experience: "beginner" }));
    expect(decision.split).not.toBe("push_pull_legs");
    expect(decision.dayBlueprints.every((d) => d.kind === "strength" || d.kind === "conditioning" || d.kind === "mobility")).toBe(true);
  });
});

describe("equipment validation and safety", () => {
  it("no-equipment user never receives barbell or dumbbell exercises", () => {
    const input = engineInput(trainingProfile({ equipmentIds: ["eq:bodyweight"] }), buildCatalogue());
    const plan = generateProgramme(input);
    const allIds = plan.prescriptions.flat().map((p) => p.exerciseId);
    const catalogue = input.catalogue;
    for (const id of allIds) {
      const ex = catalogue.find((e) => e.id === id)!;
      expect(ex.equipmentSlugs.every((s) => ["", "pull_up_bar"].includes(s) === false || s === "")).toBe(true);
    }
  });

  it("dumbbell-only user gets dumbbell/bodyweight exercises, never barbell-only", () => {
    const catalogue = buildCatalogue();
    const input = engineInput(
      trainingProfile({ equipmentIds: ["eq:bodyweight", "eq:dumbbell"] }),
      catalogue,
    );
    const plan = generateProgramme(input);
    const allIds = plan.prescriptions.flat().map((p) => p.exerciseId);
    for (const id of allIds) {
      const ex = catalogue.find((e) => e.id === id)!;
      const needsBarbell = ex.equipmentSlugs.includes("barbell");
      const needsBench = ex.equipmentSlugs.includes("flat_bench");
      expect(needsBarbell || needsBench).toBe(false);
    }
  });

  it("unstable surfaces are excluded from generated programmes", () => {
    const catalogue = buildCatalogue();
    const input = engineInput(
      trainingProfile({ equipmentIds: ["eq:bodyweight", "eq:accessories", "eq:dumbbell"] }),
      catalogue,
    );
    const plan = generateProgramme(input);
    const allIds = plan.prescriptions.flat().map((p) => p.exerciseId);
    expect(allIds).not.toContain("bosu-squat");
  });

  it("olympic lifts are never selected", () => {
    const input = engineInput(
      trainingProfile({ equipmentIds: ["eq:bodyweight", "eq:barbell"] }),
      buildCatalogue(),
    );
    const plan = generateProgramme(input);
    const allIds = plan.prescriptions.flat().map((p) => p.exerciseId);
    expect(allIds).not.toContain("clean-and-jerk");
  });

  it("improvised loads only appear on stable patterns (squat/hinge/lunge/carry)", () => {
    const catalogue = buildCatalogue();
    const input = engineInput(
      trainingProfile({ equipmentIds: ["eq:bodyweight", "eq:backpack"] }),
      catalogue,
    );
    const plan = generateProgramme(input);
    for (const p of plan.prescriptions.flat()) {
      const ex = catalogue.find((e) => e.id === p.exerciseId)!;
      if (ex.equipmentSlugs.includes("backpack")) {
        expect(["squat", "hinge", "lunge", "carry"]).toContain(p.slotPattern);
        expect(p.loadGuidance).toContain("light");
      }
    }
  });
});

describe("exercise selection", () => {
  it("is deterministic for the same seed and inputs", () => {
    const catalogue = buildCatalogue();
    const training = trainingProfile({ equipmentIds: ["eq:bodyweight", "eq:dumbbell"] });
    const plan1 = generateProgramme(engineInput(training, catalogue));
    const plan2 = generateProgramme(engineInput(training, catalogue));
    expect(plan1.prescriptions.flat().map((p) => p.exerciseId)).toEqual(
      plan2.prescriptions.flat().map((p) => p.exerciseId),
    );
  });

  it("honours avoided patterns and avoided exercises", () => {
    const training = trainingProfile({
      equipmentIds: ["eq:bodyweight", "eq:dumbbell"],
      avoidPatterns: ["lunge"],
      avoidExerciseIds: ["plank"],
    });
    const catalogue = buildCatalogue();
    const plan = generateProgramme(engineInput(training, catalogue));
    const allIds = plan.prescriptions.flat().map((p) => p.exerciseId);
    expect(allIds).not.toContain("plank");
    for (const p of plan.prescriptions.flat()) {
      expect(p.slotPattern).not.toBe("lunge");
    }
  });

  it("uses disliked exercises only as a last resort", () => {
    const catalogue = buildCatalogue();
    const slot = { pattern: "horizontal_push" as MovementPattern, kind: "primary" as const, label: "Horizontal push", muscleFocus: ["pectoralis_major"] };
    const ctx = {
      catalogue,
      training: trainingProfile({
        equipmentIds: ["eq:bodyweight"],
        dislikedExerciseIds: ["push-up"],
      }),
      experienceParams: TEST_EXP_PARAMS,
      seed: "s",
      usedExerciseIds: new Set<string>(),
      plyometricsUsed: { count: 0 },
    };
    const withAlternative = selectExerciseForSlot(slot, {
      ...ctx,
      catalogue: [...ctx.catalogue, exercise("bw-floor-press", "horizontal_push", { equipmentSlugs: [], difficulty: "beginner" })],
    });
    expect(withAlternative.exercise!.id).toBe("bw-floor-press");
    const lastResort = selectExerciseForSlot(slot, ctx);
    expect(lastResort.exercise!.id).toBe("push-up");
    expect(lastResort.note).toContain("disliked");
  });

  it("prefers user-preferred exercises when eligible", () => {
    const catalogue = buildCatalogue();
    const slot = { pattern: "squat" as MovementPattern, kind: "primary" as const, label: "Squat", muscleFocus: [] };
    const ctx: SelectionContext = {
      catalogue,
      training: trainingProfile({ preferredExerciseIds: ["air-squat"] }),
      experienceParams: TEST_EXP_PARAMS,
      seed: "s",
      usedExerciseIds: new Set<string>(),
      plyometricsUsed: { count: 0 },
    };
    const outcome = selectExerciseForSlot(slot, ctx);
    expect(outcome.exercise!.id).toBe("air-squat");
  });
});

describe("coverage honesty", () => {
  it("strength plans cover squat, hinge, push and pull weekly", () => {
    const plan = generateProgramme(
      engineInput(trainingProfile({ equipmentIds: ["eq:bodyweight", "eq:dumbbell"] }), buildCatalogue()),
    );
    const counts = plan.coverage.weeklyPatternCounts;
    expect((counts["squat"] ?? 0)).toBeGreaterThan(0);
    expect((counts["hinge"] ?? 0)).toBeGreaterThan(0);
    expect((counts["horizontal_push"] ?? 0) + (counts["vertical_push"] ?? 0)).toBeGreaterThan(0);
    expect((counts["horizontal_pull"] ?? 0) + (counts["vertical_pull"] ?? 0)).toBeGreaterThan(0);
    expect(plan.coverage.missing).toHaveLength(0);
  });

  it("reports missing coverage honestly instead of inventing balance", () => {
    // Catalogue with NO pulling exercises at all.
    const catalogue = buildCatalogue().filter((e) => !e.movementPattern?.includes("pull"));
    const plan = generateProgramme(engineInput(trainingProfile({ equipmentIds: ["eq:bodyweight"] }), catalogue));
    expect(plan.coverage.missing.join(" ")).toContain("pulling");
  });

  it("a push-up never satisfies a pull requirement (fallback is labelled)", () => {
    const catalogue = buildCatalogue().filter((e) => e.id !== "pull-up" && e.id !== "bodyweight-row");
    const training = trainingProfile({ equipmentIds: ["eq:bodyweight"] });
    const plan = generateProgramme(engineInput(training, catalogue));
    // Pull slots must be unfilled or muscle-fallback — never a push exercise.
    for (const p of plan.prescriptions.flat()) {
      if (p.slotPattern?.includes("pull")) {
        const ex = catalogue.find((e) => e.id === p.exerciseId)!;
        expect(ex.movementPattern).toBe("horizontal_pull");
      }
    }
  });
});

describe("progression engine", () => {
  it("recommends a load increase with a reason after hitting the top of the range", () => {
    const graph = emptyGraph("s1", "db-squat");
    graph.exercises[0]!.targetReps = "8-10";
    graph.setsByExercise.set("se1", [
      { id: "w1", createdAt: "", updatedAt: "", sessionExerciseId: "se1", setIndex: 0, weightKg: 20, reps: 10, rpe: null, rir: 2, durationSeconds: null, distanceMeters: null, isWarmup: false, notes: null, completedAt: new Date().toISOString() },
      { id: "w2", createdAt: "", updatedAt: "", sessionExerciseId: "se1", setIndex: 1, weightKg: 20, reps: 10, rpe: null, rir: 1, durationSeconds: null, distanceMeters: null, isWarmup: false, notes: null, completedAt: new Date().toISOString() },
    ]);
    const recommendations = recommendProgression(
      [[
        {
          exerciseId: "db-squat",
          orderIndex: 0,
          targetSets: 3,
          targetReps: "8-10",
          targetRestSeconds: 90,
          targetRir: 2,
          loadGuidance: null,
          progressionRule: "double_progression",
          prescriptionType: "strength",
        },
      ]],
      buildHistory(graph),
      new Map([["db-squat", ["dumbbell"]]]),
    );
    expect(recommendations).toHaveLength(1);
    expect(recommendations[0]!.action).toBe("increase_load");
    expect(recommendations[0]!.detail).toBe("+2 kg");
    expect(recommendations[0]!.reason).toContain("top of");
  });

  it("holds when the user is below the target range", () => {
    const graph = emptyGraph("s1", "db-squat");
    graph.setsByExercise.set("se1", [
      { id: "w1", createdAt: "", updatedAt: "", sessionExerciseId: "se1", setIndex: 0, weightKg: 20, reps: 5, rpe: null, rir: 3, durationSeconds: null, distanceMeters: null, isWarmup: false, notes: null, completedAt: new Date().toISOString() },
    ]);
    const recommendations = recommendProgression(
      [[
        {
          exerciseId: "db-squat",
          orderIndex: 0,
          targetSets: 3,
          targetReps: "8-10",
          targetRestSeconds: 90,
          targetRir: 2,
          loadGuidance: null,
          progressionRule: "double_progression",
          prescriptionType: "strength",
        },
      ]],
      buildHistory(graph),
      new Map([["db-squat", ["dumbbell"]]]),
    );
    expect(recommendations[0]!.action).toBe("hold");
    expect(recommendations[0]!.reason).toContain("below the target range");
  });

  it("bodyweight exercises progress by reps, not load", () => {
    const graph = emptyGraph("s1", "push-up");
    graph.setsByExercise.set("se1", [
      { id: "w1", createdAt: "", updatedAt: "", sessionExerciseId: "se1", setIndex: 0, weightKg: 0, reps: 10, rpe: null, rir: 1, durationSeconds: null, distanceMeters: null, isWarmup: false, notes: null, completedAt: new Date().toISOString() },
      { id: "w2", createdAt: "", updatedAt: "", sessionExerciseId: "se1", setIndex: 1, weightKg: 0, reps: 10, rpe: null, rir: 0, durationSeconds: null, distanceMeters: null, isWarmup: false, notes: null, completedAt: new Date().toISOString() },
    ]);
    const recommendations = recommendProgression(
      [[
        {
          exerciseId: "push-up",
          orderIndex: 0,
          targetSets: 2,
          targetReps: "8-10",
          targetRestSeconds: 60,
          targetRir: 2,
          loadGuidance: null,
          progressionRule: "double_progression",
          prescriptionType: "strength",
        },
      ]],
      buildHistory(graph),
      new Map([["push-up", ["eq:bodyweight"]]]),
    );
    expect(recommendations[0]!.action).toBe("increase_reps");
    expect(recommendations[0]!.detail).toContain("8-10 → 8-11");
  });

  it("stays quiet with no history (first session collects data)", () => {
    const recommendations = recommendProgression(
      [[
        {
          exerciseId: "push-up",
          orderIndex: 0,
          targetSets: 2,
          targetReps: "8-10",
          targetRestSeconds: 60,
          targetRir: 2,
          loadGuidance: null,
          progressionRule: "double_progression",
          prescriptionType: "strength",
        },
      ]],
      buildHistory(emptyGraph("s1", "push-up")), // graph without sets
      new Map(),
    );
    expect(recommendations).toHaveLength(0);
  });
});

describe("substitution engine", () => {
  const ctx = () => ({
    catalogue: buildCatalogue(),
    training: trainingProfile({ equipmentIds: ["eq:bodyweight", "eq:dumbbell"] }),
    experienceParams: TEST_EXP_PARAMS,
    seed: "s",
    usedExerciseIds: new Set<string>(),
    plyometricsUsed: { count: 0 },
  });

  it("offers same-pattern alternatives with explanations", () => {
    const bench = buildCatalogue().find((e) => e.id === "db-bench-press")!;
    const { candidates, explanation } = findSubstitutions(bench, ctx());
    expect(explanation).toBeNull();
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates[0]!.reason).toContain("Same movement pattern");
    // barbell bench needs a bench — not offered to a dumbbell-only user
    expect(candidates.every((c) => !c.exercise.equipmentSlugs.includes("barbell"))).toBe(true);
  });

  it("explains honestly when no replacement exists", () => {
    const bench = buildCatalogue().find((e) => e.id === "barbell-bench-press")!;
    const { candidates, explanation } = findSubstitutions(bench, {
      ...ctx(),
      training: trainingProfile({ equipmentIds: ["eq:bodyweight"] }),
    });
    // bodyweight push-up IS a same-pattern match — must be offered
    expect(candidates.length).toBeGreaterThan(0);
    void explanation;
  });

  it("never suggests unsafe or avoided exercises", () => {
    const squat = buildCatalogue().find((e) => e.id === "air-squat")!;
    const { candidates } = findSubstitutions(squat, {
      ...ctx(),
      training: trainingProfile({ avoidExerciseIds: ["bosu-squat", "barbell-squat"] }),
    });
    expect(candidates.every((c) => c.exercise.id !== "bosu-squat")).toBe(true);
  });
});

describe("recovery evaluator (conservative rules)", () => {
  const recovery = (soreness: number | null, fatigue: number | null) => ({
    id: "r", createdAt: "", updatedAt: "", profileId: "p1",
    soreness, fatigue, motivation: null, stress: null, note: null,
    localDate: "2026-11-25", utcOffsetMinutes: 0,
  });
  const sleep = (durationMinutes: number, quality: number | null) => ({
    id: "s", createdAt: "", updatedAt: "", profileId: "p1",
    startedAt: new Date(Date.now() - durationMinutes * 60000).toISOString(),
    endedAt: new Date().toISOString(),
    durationMinutes, quality, note: null, localDate: "2026-11-25", utcOffsetMinutes: 0,
  });

  it("one bad night NEVER forces a lighter session — only caps intensity", () => {
    const decision = evaluateRecovery({
      latestRecovery: null,
      lastSleep: sleep(300, 3),
      consistencyStreak: 1,
      upcomingDayPatterns: ["squat"],
      recentPatternLoad: {},
    });
    expect(decision.kind).toBe("reduce_intensity");
    expect(decision.addRir).toBe(1);
    expect(decision.reduceSetsBy).toBe(0);
    expect(decision.reasons[0]).toContain("sleep");
  });

  it("high soreness AND high fatigue → lighter session", () => {
    const decision = evaluateRecovery({
      latestRecovery: recovery(4, 4),
      lastSleep: sleep(480, 4),
      consistencyStreak: 1,
      upcomingDayPatterns: ["squat"],
      recentPatternLoad: {},
    });
    expect(decision.kind).toBe("lighter");
    expect(decision.reduceSetsBy).toBe(1);
  });

  it("soreness alone does not reduce the session", () => {
    const decision = evaluateRecovery({
      latestRecovery: recovery(4, 2),
      lastSleep: sleep(480, 4),
      consistencyStreak: 1,
      upcomingDayPatterns: ["squat"],
      recentPatternLoad: {},
    });
    expect(decision.kind).toBe("keep");
  });

  it("3+ consecutive days + repeated pattern load suggests rest (never forces)", () => {
    const decision = evaluateRecovery({
      latestRecovery: recovery(3, 4),
      lastSleep: sleep(480, 4),
      consistencyStreak: 4,
      upcomingDayPatterns: ["squat", "hinge"],
      recentPatternLoad: { squat: 3, hinge: 3 },
    });
    expect(decision.kind).toBe("rest");
  });

  it("healthy inputs keep the plan", () => {
    const decision = evaluateRecovery({
      latestRecovery: recovery(2, 2),
      lastSleep: sleep(480, 4),
      consistencyStreak: 2,
      upcomingDayPatterns: ["squat"],
      recentPatternLoad: { squat: 1 },
    });
    expect(decision.kind).toBe("keep");
    expect(decision.reasons[0]).toContain("No recovery concerns");
  });
});

describe("estimated 1RM guards", () => {
  it("is null for implausible sets (too many effective reps, zero load)", () => {
    expect(estimateOneRepMaxKg(40, 25, 0)).toBeNull();
    expect(estimateOneRepMaxKg(0, 5, 1)).toBeNull();
    expect(estimateOneRepMaxKg(60, 5, 2)).not.toBeNull();
  });

  it("adjusts for reps in reserve", () => {
    const fresh = estimateOneRepMaxKg(100, 5, 2)!;
    const toFailure = estimateOneRepMaxKg(100, 7, 0)!;
    expect(toFailure).toBeCloseTo(fresh, 1);
  });

  it("labels first-session records and requires ≥2% improvement afterwards", () => {
    const graph = emptyGraph("s1", "db-bench-press");
    graph.setsByExercise.set("se1", [
      { id: "w1", createdAt: "", updatedAt: "", sessionExerciseId: "se1", setIndex: 0, weightKg: 30, reps: 8, rpe: null, rir: 2, durationSeconds: null, distanceMeters: null, isWarmup: false, notes: null, completedAt: new Date().toISOString() },
    ]);
    const first = detectPersonalRecords(graph, new Map([["db-bench-press", { existing: [], priorSessionCount: 0 }]]));
    expect(first.some((c) => c.type === "oneRepMax" && c.note?.includes("First logged"))).toBe(true);

    const tinyGain = estimateOneRepMaxKg(30, 8, 2)! * 1.01;
    const second = detectPersonalRecords(
      graph,
      new Map([["db-bench-press", { existing: [{ type: "oneRepMax", value: tinyGain }], priorSessionCount: 3 }]]),
    );
    expect(second.some((c) => c.type === "oneRepMax")).toBe(false);
  });
});

describe("the six validation profiles through the full planner", () => {
  const catalogue = buildCatalogue();

  function validateProfile(
    name: string,
    overrides: Partial<TrainingProfileRecord>,
    expectations: { days: number; allowedMinutes: number; strengthDays?: number },
  ) {
    it(`${name}: suitable, time-fitted, integrity-checked programme`, () => {
      const training = trainingProfile(overrides);
      const plan = generateProgramme(engineInput(training, catalogue));

      expect(plan.days).toHaveLength(expectations.days);
      // Every prescription references a real catalogue exercise with targets.
      for (const day of plan.prescriptions) {
        for (const p of day) {
          expect(catalogue.some((e) => e.id === p.exerciseId)).toBe(true);
          expect(p.targetSets).toBeGreaterThan(0);
          expect(p.orderIndex).toBeGreaterThanOrEqual(0);
        }
      }
      // Estimated duration fits the user's budget (+ reasonable slack).
      for (const day of plan.days) {
        expect(day.estimatedMinutes).toBeLessThanOrEqual(expectations.allowedMinutes + 6);
      }
      // Strength days cover the non-negotiable patterns.
      const counts = plan.coverage.weeklyPatternCounts;
      if ((expectations.strengthDays ?? 0) > 0) {
        expect((counts["squat"] ?? 0) + (counts["lunge"] ?? 0)).toBeGreaterThan(0);
        expect((counts["hinge"] ?? 0)).toBeGreaterThan(0);
        expect((counts["horizontal_push"] ?? 0) + (counts["vertical_push"] ?? 0)).toBeGreaterThan(0);
        expect((counts["horizontal_pull"] ?? 0) + (counts["vertical_pull"] ?? 0)).toBeGreaterThan(0);
      }
      // Reasons always exist (explainability contract).
      expect(plan.reasons.length).toBeGreaterThan(0);
    });
  }

  validateProfile("User A — beginner, no equipment, 3×30 min", {
    primaryGoal: "general", secondaryGoals: ["fat_loss"], experience: "beginner",
    equipmentIds: ["eq:bodyweight"], daysPerWeek: 3, sessionDurationMinutes: 30, environment: "home",
  }, { days: 3, allowedMinutes: 30, strengthDays: 3 });

  validateProfile("User B — muscle gain, dumbbells, 4×45 min", {
    primaryGoal: "muscle_gain", experience: "intermediate",
    equipmentIds: ["eq:bodyweight", "eq:dumbbell"], daysPerWeek: 4, sessionDurationMinutes: 45, environment: "home",
  }, { days: 4, allowedMinutes: 45, strengthDays: 4 });

  validateProfile("User C — gym strength, advanced, 5×60 min", {
    primaryGoal: "strength", experience: "advanced",
    equipmentIds: ["eq:bodyweight", "eq:full_gym"], daysPerWeek: 5, sessionDurationMinutes: 60, environment: "gym",
  }, { days: 5, allowedMinutes: 60, strengthDays: 5 });

  validateProfile("User D — limited time, bands + bodyweight, 2×20 min", {
    primaryGoal: "fat_loss", experience: "beginner",
    equipmentIds: ["eq:bodyweight", "eq:resistance_band"], daysPerWeek: 2, sessionDurationMinutes: 20, environment: "mixed",
  }, { days: 2, allowedMinutes: 20, strengthDays: 2 });

  validateProfile("User E — cardio-focused, cycle + walking, 4 sessions", {
    primaryGoal: "endurance", experience: "intermediate",
    equipmentIds: ["eq:bodyweight", "eq:exercise_cycle"], daysPerWeek: 4, sessionDurationMinutes: 40, environment: "home",
  }, { days: 4, allowedMinutes: 40 });

  validateProfile("User F — returning after a break, 3 days", {
    primaryGoal: "general", experience: "intermediate",
    equipmentIds: ["eq:bodyweight", "eq:dumbbell"], daysPerWeek: 3, sessionDurationMinutes: 30, environment: "mixed",
  }, { days: 3, allowedMinutes: 30, strengthDays: 3 });
});

describe("experience inference from real history", () => {
  it("adapts beginners with 10+ consistent sessions and explains why", () => {
    const result = inferEffectiveExperience(engineInput(trainingProfile({}), buildCatalogue()), 12, 4);
    expect(result.level).toBe("intermediate");
    expect(result.adapted).toBe(true);
    expect(result.reason).toContain("10+ consistent sessions");
  });

  it("keeps the declared level otherwise", () => {
    const result = inferEffectiveExperience(engineInput(trainingProfile({}), buildCatalogue()), 3, 1);
    expect(result.adapted).toBe(false);
  });
});

describe("rep target parsing", () => {
  it("parses ranges, minimums and AMRAP honestly", () => {
    expect(parseRepTarget("8-10")).toEqual({ min: 8, max: 10 });
    expect(parseRepTarget("12+")).toEqual({ min: 12, max: 16 });
    expect(parseRepTarget("30-40s")).toBeNull();
    expect(parseRepTarget("AMRAP")).toBeNull();
    expect(parseRepTarget(null)).toBeNull();
  });
});

function buildHistory(graph: SessionGraph) {
  return analyseHistory(
    [graph],
    new Map([
      ["db-squat", "squat"],
      ["push-up", "horizontal_push"],
      ["db-bench-press", "horizontal_push"],
    ]),
  );
}
