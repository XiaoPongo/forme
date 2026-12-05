import type { ExperienceLevel, TrainingGoal, TrainingProfileRecord } from "@/core/types/training";
import type { MovementPattern } from "@/core/types/exercise";
import type { SplitKind } from "./types";

/**
 * Split selection (Phase 2C) — deterministic rules mapping availability,
 * experience and goals onto a weekly structure. Advanced splits are never
 * assigned to beginners, low-frequency plans stay full-body, and conditioning/
 * mobility goals get purpose-built days.
 */

export interface SplitDecision {
  split: SplitKind;
  explanation: string;
  /** Skeleton of day templates (slot blueprints) in weekly order. */
  dayBlueprints: DayBlueprint[];
}

export interface DayBlueprint {
  name: string;
  focus: string;
  kind: "strength" | "conditioning" | "mobility";
  slots: Array<{ pattern: MovementPattern; kind: "primary" | "secondary" | "core" | "conditioning" | "mobility"; label: string; muscleFocus: string[] }>;
}

const slot = (
  pattern: MovementPattern,
  kind: "primary" | "secondary" | "core" | "conditioning" | "mobility",
  label: string,
  muscleFocus: string[] = [],
) => ({ pattern, kind, label, muscleFocus });

function fullBodyBlueprint(variety: 0 | 1 | 2): DayBlueprint {
  const corePatterns: MovementPattern[] = ["anti_extension", "anti_rotation", "lateral_stability", "flexion"];
  const extra: ReadonlyArray<readonly [MovementPattern, MovementPattern]> = [
    ["lunge", "carry"],
    ["vertical_push", "lunge"],
    ["carry", "lateral_stability"],
  ];
  return {
    name: "Full body",
    focus: "Full body",
    kind: "strength",
    slots: [
      // Variety-1 days lead with the UNILATERAL squat-pattern slot so weekly
      // coverage includes unilateral lower-body work even under tight budgets.
      slot(variety === 1 ? "lunge" : "squat", "primary", variety === 1 ? "Unilateral lower body" : "Squat pattern"),
      slot("horizontal_push", "primary", "Horizontal push"),
      slot("horizontal_pull", "primary", "Horizontal pull"),
      slot("hinge", "primary", "Hip hinge"),
      slot(extra[variety]![0], "secondary", "Lower body variety"),
      slot(extra[variety]![1], "secondary", "Extra pattern"),
      slot(corePatterns[variety % corePatterns.length]!, "core", "Core stability"),
    ],
  };
}

function upperBlueprint(variety: 0 | 1): DayBlueprint {
  return {
    name: variety === 0 ? "Upper A" : "Upper B",
    focus: "Upper body",
    kind: "strength",
    slots: [
      slot("horizontal_push", "primary", "Horizontal push"),
      slot("vertical_pull", "primary", "Vertical pull"),
      slot("horizontal_pull", "primary", "Horizontal pull"),
      slot("vertical_push", "secondary", "Vertical push"),
      slot("anti_extension", "core", "Core stability"),
    ],
  };
}

function lowerBlueprint(variety: 0 | 1): DayBlueprint {
  return {
    name: variety === 0 ? "Lower A" : "Lower B",
    focus: "Lower body",
    kind: "strength",
    slots: [
      slot("squat", "primary", "Squat pattern"),
      slot("hinge", "primary", "Hip hinge"),
      slot("lunge", "secondary", "Unilateral lower body"),
      slot("anti_extension", "core", "Core stability"),
    ],
  };
}

function pushBlueprint(): DayBlueprint {
  return {
    name: "Push",
    focus: "Push emphasis",
    kind: "strength",
    slots: [
      slot("horizontal_push", "primary", "Horizontal push"),
      slot("vertical_push", "primary", "Vertical push"),
      slot("horizontal_push", "secondary", "Push variety"),
      slot("anti_extension", "core", "Core stability"),
    ],
  };
}

function pullBlueprint(): DayBlueprint {
  return {
    name: "Pull",
    focus: "Pull emphasis",
    kind: "strength",
    slots: [
      slot("horizontal_pull", "primary", "Horizontal pull"),
      slot("vertical_pull", "primary", "Vertical pull"),
      slot("horizontal_pull", "secondary", "Pull variety"),
      slot("flexion", "core", "Core flexion"),
      slot("carry", "secondary", "Carry"),
    ],
  };
}

function legsBlueprint(): DayBlueprint {
  return {
    name: "Legs",
    focus: "Legs",
    kind: "strength",
    slots: [
      slot("squat", "primary", "Squat pattern"),
      slot("hinge", "primary", "Hip hinge"),
      slot("lunge", "secondary", "Unilateral lower body"),
      slot("extension", "secondary", "Posterior chain"),
      slot("anti_extension", "core", "Core stability"),
    ],
  };
}

function conditioningBlueprint(name: string, focus: string): DayBlueprint {
  return {
    name,
    focus,
    kind: "conditioning",
    slots: [
      slot("cardio", "conditioning", "Conditioning block"),
      slot("mobility", "mobility", "Cool-down mobility"),
    ],
  };
}

function mobilityBlueprint(name: string): DayBlueprint {
  return {
    name,
    focus: "Mobility & flexibility",
    kind: "mobility",
    slots: [
      slot("mobility", "mobility", "Mobility work"),
      slot("flexibility", "mobility", "Flexibility work"),
      slot("mobility", "mobility", "Mobility variety"),
    ],
  };
}

/**
 * Decide the weekly structure. Rules (in order):
 * 1. Frequency drives the skeleton — low frequency is always full-body.
 * 2. Beginners never get push/pull/legs (insufficient weekly frequency per pattern).
 * 3. Endurance-primary goals get dedicated conditioning days.
 * 4. Mobility-primary goals get mobility sessions instead of heavy days.
 * 5. Advanced users with high frequency may use PPL.
 */
export function selectSplit(training: TrainingProfileRecord): SplitDecision {
  const days = training.daysPerWeek;
  const goal: TrainingGoal = training.primaryGoal;
  const exp: ExperienceLevel = training.experience;

  // Mobility-focused: primary goal mobility AND low strength interest.
  if (goal === "mobility") {
    const blueprints: DayBlueprint[] = [];
    for (let i = 0; i < days; i++) {
      blueprints.push(i % 2 === 0 ? mobilityBlueprint(`Mobility ${Math.floor(i / 2) + 1}`) : conditioningBlueprint(`Light movement ${Math.floor(i / 2) + 1}`, "Easy conditioning"));
    }
    return { split: "mobility_focused", explanation: "Your primary goal is mobility, so sessions are built around mobility and easy movement.", dayBlueprints: blueprints };
  }

  // Cardio-focused: endurance primary → at least half the week conditions.
  if (goal === "endurance") {
    const conditioningDays = Math.max(1, Math.ceil(days / 2));
    const strengthDays = Math.max(1, days - conditioningDays);
    const blueprints: DayBlueprint[] = [];
    for (let i = 0; i < strengthDays; i++) {
      blueprints.push(fullBodyBlueprint((i % 3) as 0 | 1 | 2));
    }
    for (let i = 0; i < conditioningDays; i++) {
      blueprints.push(conditioningBlueprint(["Steady cardio", "Intervals", "Long easy session"][i % 3]!, "Conditioning"));
    }
    return {
      split: "cardio_focused",
      explanation: `Endurance goal: ${strengthDays} strength day${strengthDays === 1 ? "" : "s"} to support movement quality and ${conditioningDays} conditioning day${conditioningDays === 1 ? "" : "s"}.`,
      dayBlueprints: blueprints,
    };
  }

  if (days <= 2) {
    return {
      split: "full_body",
      explanation: "With one or two sessions per week, every session trains the whole body — the only structure that covers all patterns at this frequency.",
      dayBlueprints: Array.from({ length: days }, (_, i) => fullBodyBlueprint((i % 3) as 0 | 1 | 2)),
    };
  }

  if (days === 3) {
    if (exp === "beginner") {
      return {
        split: "full_body",
        explanation: "Three full-body sessions are the most effective and safest structure for a beginner — every pattern trains three times a week.",
        dayBlueprints: [fullBodyBlueprint(0), fullBodyBlueprint(1), fullBodyBlueprint(2)],
      };
    }
    return {
      split: "upper_lower",
      explanation: "Upper/lower plus a full-body day balances frequency and recovery at three sessions per week.",
      dayBlueprints: [upperBlueprint(0), lowerBlueprint(0), fullBodyBlueprint(1)],
    };
  }

  if (days === 4) {
    if (goal === "strength" && exp === "advanced") {
      return {
        split: "push_pull_legs",
        explanation: "Four advanced sessions: push, pull, legs and one full-body day to raise strength frequency on the big patterns.",
        dayBlueprints: [pushBlueprint(), pullBlueprint(), legsBlueprint(), fullBodyBlueprint(0)],
      };
    }
    const blueprints = [upperBlueprint(0), lowerBlueprint(0), upperBlueprint(1), lowerBlueprint(1)];
    // (Endurance-primary goals never reach this branch — handled above.)
    return {
      split: "upper_lower",
      explanation: "Upper/lower twice a week keeps every pattern at twice-weekly frequency with room to recover.",
      dayBlueprints: blueprints,
    };
  }

  if (days === 5) {
    if (exp === "beginner") {
      // Beginners get full-body ×3 + two easy days — never PPL.
      return {
        split: "full_body",
        explanation: "You are new to training: three full-body sessions plus two easy conditioning days build capacity safely — no advanced splits yet.",
        dayBlueprints: [fullBodyBlueprint(0), fullBodyBlueprint(1), fullBodyBlueprint(2), conditioningBlueprint("Easy cardio", "Conditioning"), mobilityBlueprint("Mobility")],
      };
    }
    if (exp === "intermediate") {
      return {
        split: "upper_lower",
        explanation: "Upper/lower ×2 plus one conditioning day — high frequency without advanced complexity.",
        dayBlueprints: [upperBlueprint(0), lowerBlueprint(0), upperBlueprint(1), lowerBlueprint(1), conditioningBlueprint("Conditioning", "Conditioning")],
      };
    }
    return {
      split: "push_pull_legs",
      explanation: "Five advanced sessions: push/pull/legs plus an upper/lower pair for pattern frequency.",
      dayBlueprints: [pushBlueprint(), pullBlueprint(), legsBlueprint(), upperBlueprint(0), lowerBlueprint(0)],
    };
  }

  // 6-7 days
  if (exp === "advanced") {
    return {
      split: "push_pull_legs",
      explanation: "Six sessions: push/pull/legs twice — the classic high-frequency structure for advanced training.",
      dayBlueprints: [pushBlueprint(), pullBlueprint(), legsBlueprint(), pushBlueprint(), pullBlueprint(), legsBlueprint()],
    };
  }
  return {
    split: "upper_lower",
    explanation: "High frequency without advanced splits: upper/lower ×2, one conditioning day and one mobility day. Consider reserving more rest days until you are training consistently.",
    dayBlueprints: [upperBlueprint(0), lowerBlueprint(0), upperBlueprint(1), lowerBlueprint(1), conditioningBlueprint("Conditioning", "Conditioning"), mobilityBlueprint("Mobility")].slice(0, days),
  };
}
