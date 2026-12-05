import type { FormeDatabase } from "./dexie";

/**
 * Schema versioning & migration policy.
 *
 * Dexie records which version of the schema created a database and replays
 * pending `upgrade()` blocks in order on open. The policy:
 *
 * 1. NEVER edit an existing version block in `dexie.ts`. Version 1 shipped
 *    with FORME 0.1.0 and is frozen.
 * 2. To change the schema, append a new version:
 *
 *    ```ts
 *    this.version(DB_SCHEMA_VERSION + 1)
 *      .stores({
 *        // only the tables that change
 *        weightEntries: "id, profileId, localDate, source, &[profileId+localDate]",
 *      })
 *      .upgrade(async (tx) => {
 *        // tx.table("weightEntries") — backfill new fields with defaults.
 *        // Return values are ignored; throw to abort the upgrade.
 *      });
 *    ```
 *
 * 3. New tables must always be added with a new version (even if empty for
 *    users upgrading — Dexie creates them on the spot).
 * 4. Version constants live in `core/constants/db.ts`; bump `DB_SCHEMA_VERSION`
 *    in the same commit as the new `this.version(...)` block and update
 *    DATA_MODEL.md.
 * 5. Destructive operations (dropping a table/index) require a documented
 *    copy-forward upgrade: read all rows, transform, clear the table, write
 *    back — inside the upgrade transaction. "No silent data deletion" applies
 *    to migrations too.
 */

export interface SchemaVersionInfo {
  version: number;
  tables: readonly string[];
}

/** Introspect a database instance — used by tests and the settings screen. */
export async function getSchemaInfo(db: FormeDatabase): Promise<SchemaVersionInfo> {
  await db.open();
  return {
    version: db.verno,
    tables: db.tables.map((t) => t.name),
  };
}
