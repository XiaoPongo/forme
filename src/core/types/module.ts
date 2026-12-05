/**
 * Self-describing module manifest. Every module in `src/modules/*` exports a
 * `MODULE_INFO` constant of this shape; the Settings → About screen (and
 * future diagnostics) can render the real module map from these values
 * instead of hard-coded copy that drifts.
 */
export interface FormeModuleInfo {
  /** Stable module id, e.g. `workout-engine`. */
  id: string;
  /** Human title, e.g. "Workout engine". */
  title: string;
  /** One-sentence responsibility statement. */
  summary: string;
  /** Build phase in which the module becomes functional. */
  phase: number;
  /** `foundation` = scaffolding only; `active` = shipped. */
  status: "foundation" | "active";
}
