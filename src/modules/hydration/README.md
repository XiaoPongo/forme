# modules/hydration

Phase 3 module. Quick-log water intake (ml, canonical) as individual events;
daily totals are aggregated in queries, so entries are never overwritten and
history is complete.

Phase 1 provides:

- `hydrationEntries` table (`profileId`, `localDate`, `amountMl`,
  `beverageType`, `loggedAt`) — `core/types/wellbeing.ts`.
- Display conversion via `core/domain/units.ts` (`ml` ↔ `fl oz`).

Future contract: `HydrationRepository` (validate → add, list by day range),
quick-add UI (customisable amounts), optional daily goal stored per profile.
