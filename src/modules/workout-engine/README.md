# modules/workout-engine

The training core: deterministic programme generation, workout execution,
progression, PR detection, adaptive scheduling and the coach. All rule logic
is pure functions with explicit inputs; the module orchestrates them and
persists through the repositories.

What lives here (implemented + tested):

- **Generation** — `planner.ts` / `generate-service.ts` / `split-selector.ts` /
  `exercise-selector.ts` / `strategy.ts` / `coverage.ts`: goals + experience +
  available equipment → a deterministic plan (same inputs → same plan; every
  generated item carries the rule id that produced it).
- **Execution** — `session-service.ts` / `completion-service.ts`: transactional
  session creation, set logging with RPE/duration/distance variants per
  exercise type, completion with inline summary. Live state persists via the
  validated `workout.activeSessionState` setting so a reload never loses a
  session.
- **Progression & records** — `progression.ts` (double progression with
  explicit bounds, `strategy.ts` load increments), `pr-detection.ts`
  (guarded estimated 1RM + best-weight/reps PRs with provenance).
- **Adaptive scheduling** — `schedule.ts` / `history-analyser.ts` /
  `apply-recovery.ts` / `recovery-evaluator.ts`: schedule pointer with skip
  semantics (missed work never stacks), recovery-aware adjustments.
- **Coach** — `coach-rules.ts` / `coach.ts`: conservative, min-history-gated
  insights (progression, consistency, volume trend, coverage, recovery,
  deload, schedule); persisted with 24h dedupe, dismissible, never rewrites
  programmes.

Rules:

- Generation and progression rules are pure functions with typed inputs and
  explainable outputs (a reason always accompanies a change).
- No network access: plans, execution and the coach work fully offline.
- No invented data: an empty history yields gated/neutral guidance, not
  fabricated numbers.
