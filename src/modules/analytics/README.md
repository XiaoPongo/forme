# modules/analytics

Phase 4 module. Trend lines, weekly volume aggregates and consistency
statistics, computed on-device from the user's own history.

Phase 1 decisions that bind this module:

- Charts, when introduced, may add `recharts` — the dependency is
  deliberately absent until a chart exists ("Recharts, installed only if
  required by an implemented feature").
- Aggregations are pure functions over repository queries; results derived
  from data are recomputable, never cached as unexplained facts.
- The analytics layer NEVER estimates missing data — gaps in the log show as
  gaps.

Data it will read: `weightEntries`, `bodyMeasurements`, `bodyFatEntries`,
`workoutSessions`/`workoutSets`, `recoveryEntries`, `sleepEntries`,
`hydrationEntries` — all indexed for date-range queries in Phase 1.
