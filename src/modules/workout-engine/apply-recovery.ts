import type { RecoveryDecision } from "./types";
import type { PlannedExercise } from "@/core/validation/training";

/**
 * Recovery application (Phase 2C/3 bridge): turns a RecoveryDecision into
 * concrete, explained adjustments for ONE session at start time. The template
 * is never modified — adjustments live in the created session copy.
 */

export interface RecoveryApplication {
  prescriptions: PlannedExercise[];
  notes: string[];
}

export function applyRecoveryToPrescriptions(
  prescriptions: PlannedExercise[],
  decision: RecoveryDecision,
): RecoveryApplication {
  if (decision.kind === "keep") {
    return { prescriptions, notes: decision.reasons };
  }

  const notes: string[] = [...decision.reasons];

  if (decision.kind === "lighter") {
    // One fewer set per exercise; the single most demanding strength slot is
    // trimmed first if there are many exercises.
    const adjusted = prescriptions.map((p) => {
      if (p.prescriptionType !== "strength") return p;
      return { ...p, targetSets: Math.max(1, p.targetSets - decision.reduceSetsBy), notes: joinNotes(p.notes, "Reduced for recovery (lighter session).") };
    });
    notes.push("Volume reduced: one set fewer per exercise. Finish early if you need to — that is the point of a lighter day.");
    return { prescriptions: adjusted, notes };
  }

  if (decision.kind === "reduce_intensity") {
    const adjusted = prescriptions.map((p) => {
      if (p.prescriptionType !== "strength") return p;
      const nextRir = p.targetRir === null || p.targetRir === undefined ? decision.addRir : p.targetRir + decision.addRir;
      return { ...p, targetRir: Math.min(5, nextRir), notes: joinNotes(p.notes, "Intensity capped for today (short/poor sleep): leave extra reps in reserve, no load increases.") };
    });
    return { prescriptions: adjusted, notes };
  }

  // kind === "rest" is a SUGGESTION — if the user starts anyway, run the plan
  // with intensity capped.
  const adjusted = prescriptions.map((p) => {
    if (p.prescriptionType !== "strength") return p;
    const nextRir = p.targetRir === null || p.targetRir === undefined ? 2 : p.targetRir + 1;
    return { ...p, targetRir: Math.min(5, nextRir), notes: joinNotes(p.notes, "You chose to train despite a rest suggestion — effort kept conservative.") };
  });
  notes.push("Running the session anyway — kept conservative. A rest day would also be a reasonable choice.");
  return { prescriptions: adjusted, notes };
}

function joinNotes(existing: string | null | undefined, addition: string): string {
  return existing ? `${existing} ${addition}` : addition;
}
