# core/rules

Home for deterministic, user-auditable training rules that are **not owned by a
single module**. Deliberately empty of logic right now: the Phase 2–4 rules all
live INSIDE their owning modules as pure functions, where their data sources
are explicit.

Where the rules actually live:

- Progression, PR detection, recovery scaling, split/exercise selection,
  coach rules — `src/modules/workout-engine/` (`progression.ts`,
  `pr-detection.ts`, `recovery-evaluator.ts`, `split-selector.ts`,
  `exercise-selector.ts`, `coach-rules.ts`, …). Each is a pure function or a
  rule table over typed inputs, unit-tested in
  `tests/unit/workout-engine.test.ts` / `coach-rules.test.ts`.
- Analytics aggregations (week buckets, PRs, trends) —
  `src/modules/analytics/compute.ts`.

Contract for any rule added to THIS folder:

1. Pure function: typed input → typed output. No database, no React, no clock.
2. Explainable: returns *why* (a reason string or structured explanation),
   never just a number. FORME's workout logic must be auditable by the user.
3. Unit-tested: every rule has a test file under `tests/unit/`.

Until a rule that is genuinely module-independent appears, this folder
intentionally contains no code — there is no placeholder logic that could be
mistaken for a working engine.
