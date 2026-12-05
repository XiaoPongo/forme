# modules/recovery

Phase 3 module. Stores daily subjective recovery ratings that the progression
rules will use to contextualise load (e.g. explaining why a deload is
suggested).

Phase 1 provides:

- `recoveryEntries` table (soreness/fatigue/motivation/stress, 1–5 scale,
  one per local day, timezone preserved) — `core/types/wellbeing.ts`.
- Index on `[profileId+localDate]` patterns via `profileId` + `localDate`
  columns in `lib/db/dexie.ts`.

Future module shape (contract):

- `RecoveryRepository` following the `MeasurementRepository` pattern
  (validate → upsert by day, no deletes).
- UI: quick 1–5 tappable scale per dimension on the Activity page.
- Rule integration via `core/rules/recovery/readiness.ts` (pure function).
