import type { FormeModuleInfo } from "@/core/types/module";

export const MODULE_INFO: FormeModuleInfo = {
  id: "workout-engine",
  title: "Workout engine",
  summary:
    "Deterministic, explainable programme generation, progression, substitutions and recovery-aware adjustments built on the local catalogue.",
  phase: 2,
  status: "active",
};

export type {
  EngineInput,
  ProgrammePlan,
  PlannedDay,
  CoverageAssessment,
  ProgressionRecommendation,
  RecoveryDecision,
  SessionGraph,
  SplitKind,
  SlotKind,
} from "./types";
export { GOAL_PARAMETERS, EXPERIENCE_PARAMETERS, loadIncrementKg, sessionExerciseBudget } from "./strategy";
export { selectSplit } from "./split-selector";
export {
  selectExerciseForSlot,
  findSubstitutions,
  seededShuffle,
  type SelectionContext,
  type SubstitutionCandidate,
} from "./exercise-selector";
export { engineExclusionReason, exerciseEquipmentVerdict, isOlympicLift, isPlyometric } from "./equipment-validator";
export { assessWeeklyCoverage, patternLoadLastWeek } from "./coverage";
export {
  analyseHistory,
  parseRepTarget,
  allSetsAtTopOfRange,
  describeLastPerformance,
  type HistorySummary,
} from "./history-analyser";
export { evaluateRecovery, describeRecoveryState, type RecoveryContext } from "./recovery-evaluator";
export {
  estimateOneRepMaxKg,
  detectPersonalRecords,
  detectCardioRecords,
  effectiveReps,
  type PersonalRecordCandidate,
} from "./pr-detection";
export { generateProgramme, inferEffectiveExperience, warmupGuidanceFor, cooldownGuidanceFor } from "./planner";
export { recommendProgression } from "./progression";
export {
  generateAndActivateProgramme,
  type GenerateOptions,
  type GeneratedProgramme,
} from "./generate-service";
export {
  startSessionFromDay,
  getResumableSession,
  persistExecutionState,
  clearActiveWorkoutState,
  type StartSessionResult,
} from "./session-service";
export { applyRecoveryToPrescriptions } from "./apply-recovery";
export { completeSession, targetsOf, type WorkoutSummary, type CompletedExerciseSummary } from "./completion-service";
export {
  computeNextSession,
  advancePointer,
  writeSchedule,
  getScheduleState,
  reentryAdvice,
  type NextSessionInfo,
} from "./schedule";
export { refreshCoachInsights } from "./coach";
