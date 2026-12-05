import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DB_TABLE_NAMES, DB_SCHEMA_VERSION } from "@/core/constants/db";
import { createFormeDatabase, FormeDatabase } from "@/lib/db/dexie";
import { getSchemaInfo } from "@/lib/db/schema";
import { createFormeRepositories } from "@/lib/repositories";

let counter = 0;
function freshDb(): FormeDatabase {
  return createFormeDatabase(`forme-test-db-${++counter}`);
}

describe("FORME database", () => {
  let db: FormeDatabase;

  beforeEach(() => {
    db = freshDb();
  });

  afterEach(async () => {
    db.close();
  });

  it("initializes against IndexedDB", async () => {
    await db.open();
    expect(db.isOpen()).toBe(true);
    expect(db.name).toMatch(/^forme-test-db-/);
    expect(db.verno).toBe(DB_SCHEMA_VERSION);
  });

  it("exposes all 23 tables of schema version 1", async () => {
    const info = await getSchemaInfo(db);
    expect(info.version).toBe(DB_SCHEMA_VERSION);
    expect([...info.tables].sort()).toEqual([...DB_TABLE_NAMES].sort());
  });

  it("inserts and retrieves a record", async () => {
    const repos = createFormeRepositories(db);
    const profile = await repos.profiles.create({ name: "Test User", unitSystem: "metric" });
    const fetched = await db.profiles.get(profile.id);
    expect(fetched?.name).toBe("Test User");
    expect(fetched?.createdAt).toBe(profile.createdAt);
  });

  it("settings persist across reopen of the same database name", async () => {
    const repos = createFormeRepositories(db);
    await repos.settings.setCurrentProfileId("123e4567-e89b-42d3-a456-426614174000");

    // Close and reopen the SAME name — the durable-persistence path.
    const name = db.name;
    db.close();
    const db2 = createFormeDatabase(name);
    try {
      const repos2 = createFormeRepositories(db2);
      expect(await repos2.settings.getCurrentProfileId()).toBe(
        "123e4567-e89b-42d3-a456-426614174000",
      );
    } finally {
      db2.close();
    }
  });

  it("rejects invalid records at the repository boundary", async () => {
    const repos = createFormeRepositories(db);
    await expect(
      // name is required, unitSystem is a closed enum
      repos.profiles.create({ name: "", unitSystem: "stone" as never }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(await db.profiles.count()).toBe(0);
  });

  it("runs multi-record operations inside transactions (profile + settings)", async () => {
    const repos = createFormeRepositories(db);
    const profile = await repos.profiles.create({ name: "Tx User", unitSystem: "imperial" });
    expect(await repos.profiles.getCurrentId()).toBe(profile.id);
  });
});
