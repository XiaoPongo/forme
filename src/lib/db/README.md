# lib/db

Dexie.js wrapper around IndexedDB — the ONLY place that knows Dexie exists.

## Files

- `dexie.ts` — `FormeDatabase` (25 tables, schema version 4), table map, shared
  `getDb()` singleton, `createFormeDatabase()` factory for tests/CLI.
- `schema.ts` — migration policy. **Read it before changing the schema.**
- `errors.ts` — `DataError` taxonomy (NOT_FOUND / VALIDATION_FAILED / CONFLICT /
  STORAGE_UNAVAILABLE / UNKNOWN) and Dexie→DataError conversion.
- `transactions.ts` — multi-table transaction helpers.

## Rules

1. UI components and stores NEVER import from here — they go through
   `lib/repositories`.
2. Operations touching more than one related record MUST run inside
   `db.transaction('rw', [...tables], ...)`.
3. Catalogue tables are refreshed by upsert; user tables are never touched by
   imports.
4. Records are never deleted implicitly. When deletion becomes a feature, it is
   an explicit, confirmed, logged user action.
