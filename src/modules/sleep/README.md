# modules/sleep

Phase 3 module. One entry per night: started/ended instants (ISO, UTC) plus
`durationMinutes` denormalised at write time, `quality` (1–5), and the
`localDate` of the *night-of* day so sleep pairs naturally with the training
day that follows.

Phase 1 provides:

- `sleepEntries` table — `core/types/wellbeing.ts`.
- Index on `profileId` + `localDate` in `lib/db/dexie.ts`.

Future contract: `SleepRepository` (validate: `endedAt > startedAt`, duration
recomputed server-… client-side, never trusted from input), entry UI on the
Activity page, and integration points for recovery-based rules.
