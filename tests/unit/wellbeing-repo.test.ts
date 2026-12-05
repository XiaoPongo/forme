import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFormeDatabase, FormeDatabase } from "@/lib/db/dexie";
import { createFormeRepositories, type FormeRepositories } from "@/lib/repositories";
import { currentLocalDay } from "@/core/domain/day";

/**
 * Regression tests for the Phase 3.1 fix: the wellbeing repository queries
 * the `[profileId+localDate]` compound index on hydrationEntries and
 * recoveryEntries, but schema v3 never declared those indexes — every query
 * threw SchemaError and the UI showed "Storage unavailable". Schema v4
 * declares them; these tests pin the behaviour.
 */

let counter = 0;
let db: FormeDatabase;
let repos: FormeRepositories;
const day = () => currentLocalDay(new Date());

beforeEach(() => {
  db = createFormeDatabase(`wellbeing-regression-${++counter}`);
  repos = createFormeRepositories(db);
});

afterEach(() => {
  db.close();
});

describe("wellbeing repository (compound-index regression)", () => {
  it("totalHydrationForDay aggregates per local day", async () => {
    const d = day();
    await repos.wellbeing.addHydrationEntry({
      profileId: "p1", localDate: d.localDate, utcOffsetMinutes: d.utcOffsetMinutes,
      amountMl: 250, beverageType: null,
    });
    await repos.wellbeing.addHydrationEntry({
      profileId: "p1", localDate: d.localDate, utcOffsetMinutes: d.utcOffsetMinutes,
      amountMl: 500, beverageType: null,
    });
    const total = await repos.wellbeing.totalHydrationForDay("p1", d.localDate);
    expect(total).toBe(750);
    // Other days/profiles are never mixed in.
    expect(await repos.wellbeing.totalHydrationForDay("p1", "2020-01-01")).toBe(0);
    expect(await repos.wellbeing.totalHydrationForDay("p2", d.localDate)).toBe(0);
  });

  it("recovery check-in upserts per day (re-logging replaces, never duplicates)", async () => {
    const d = day();
    const first = await repos.wellbeing.upsertRecoveryEntry({
      profileId: "p1", localDate: d.localDate, utcOffsetMinutes: d.utcOffsetMinutes,
      soreness: 3, fatigue: 2, motivation: null, stress: null, note: null,
    });
    const second = await repos.wellbeing.upsertRecoveryEntry({
      profileId: "p1", localDate: d.localDate, utcOffsetMinutes: d.utcOffsetMinutes,
      soreness: 4, fatigue: 4, motivation: null, stress: null, note: "tired",
    });
    expect(second.id).toBe(first.id); // same row replaced
    const entry = await repos.wellbeing.getRecoveryEntry("p1", d.localDate);
    expect(entry?.soreness).toBe(4);
    expect(entry?.note).toBe("tired");
    const all = await repos.wellbeing.listRecoveryEntries("p1");
    expect(all).toHaveLength(1);
  });

  it("the hydration progress path (home quick check-in) works end-to-end", async () => {
    // The home dashboard's quick check-in writes via upsertRecoveryEntry and
    // the activity page reads via listRecoveryEntries — both must work.
    const d = day();
    await repos.wellbeing.upsertRecoveryEntry({
      profileId: "p1", localDate: d.localDate, utcOffsetMinutes: d.utcOffsetMinutes,
      soreness: 2, fatigue: 2, motivation: null, stress: null, note: null,
    });
    const entries = await repos.wellbeing.listRecoveryEntries("p1", 1);
    expect(entries[0]?.soreness).toBe(2);
  });
});

describe("schema v3 → v4 migration (missing compound indexes)", () => {
  /**
   * A v3-era database (no `[profileId+localDate]` indexes on
   * hydrationEntries/recoveryEntries) must upgrade to v4 with its rows
   * intact and the queries working — this is exactly what existing user
   * installs go through.
   */
  it("upgrades a v3 database and keeps wellbeing data queryable", async () => {
    const name = `wellbeing-v3-migration-${++counter}`;

    // --- Create a v3-shaped database: declare ONLY the v3 schema. ---
    class LegacyV3 extends Dexie {
      hydrationEntries!: Dexie.Table<Record<string, unknown>, string>;
      recoveryEntries!: Dexie.Table<Record<string, unknown>, string>;
      constructor() {
        super(name);
        this.version(3).stores({
          recoveryEntries: "id, profileId, localDate",
          hydrationEntries: "id, profileId, localDate, loggedAt",
        });
      }
    }
    const legacy = new LegacyV3();
    await legacy.open();
    const d = day();
    const now = new Date().toISOString();
    await legacy.hydrationEntries.add({
      id: "h1", createdAt: now, updatedAt: now, profileId: "p1",
      localDate: d.localDate, utcOffsetMinutes: d.utcOffsetMinutes,
      amountMl: 300, beverageType: null, loggedAt: now,
    });
    await legacy.recoveryEntries.add({
      id: "r1", createdAt: now, updatedAt: now, profileId: "p1",
      localDate: d.localDate, utcOffsetMinutes: d.utcOffsetMinutes,
      soreness: 3, fatigue: 3, motivation: null, stress: null, note: null,
    });
    legacy.close();

    // --- Open with the CURRENT schema (v4): the upgrade must run. ---
    const upgraded = createFormeDatabase(name);
    const upgradedRepos = createFormeRepositories(upgraded);
    // Compound-index queries that BROKE on v3 now succeed.
    expect(await upgradedRepos.wellbeing.totalHydrationForDay("p1", d.localDate)).toBe(300);
    const recovery = await upgradedRepos.wellbeing.getRecoveryEntry("p1", d.localDate);
    expect(recovery?.fatigue).toBe(3);
    // Writes continue to work on the upgraded schema.
    await upgradedRepos.wellbeing.addHydrationEntry({
      profileId: "p1", localDate: d.localDate, utcOffsetMinutes: d.utcOffsetMinutes,
      amountMl: 200, beverageType: null,
    });
    expect(await upgradedRepos.wellbeing.totalHydrationForDay("p1", d.localDate)).toBe(500);
    upgraded.close();
  });

  it("tolerates a corrupt row during the curated-pattern backfill (migration failure recovery)", async () => {
    // The v3 upgrade backfills curated movement patterns onto every exercise
    // row; a row without a slug must be skipped, not abort the upgrade.
    const name = `wellbeing-corrupt-migration-${++counter}`;
    class LegacyWithCorruptRow extends Dexie {
      exercises!: Dexie.Table<Record<string, unknown>, string>;
      constructor() {
        super(name);
        // v2-shaped database: the backfill upgrade attached to the app's v3
        // only runs when the version INCREASES (2 → 3), so the legacy fixture
        // must stop at v2 — matching what a real v2-era install looks like.
        this.version(2).stores({
          exercises:
            "id, slug, name, category, source, bodyPart, &[source+sourceId], isDeprecated, movementPattern, exerciseType, progressionFamily",
        });
      }
    }
    const legacy = new LegacyWithCorruptRow();
    await legacy.open();
    const now = new Date().toISOString();
    await legacy.exercises.add({ id: "corrupt", createdAt: now, updatedAt: now }); // no slug
    await legacy.exercises.add({
      // A REAL curated RepDB slug (the fixture must not invent ids).
      id: "ok", slug: "bodyweight-squat", createdAt: now, updatedAt: now, source: "repdb", sourceId: "bodyweight-squat",
    });
    legacy.close();

    const upgraded = createFormeDatabase(name);
    // Opening runs the v3 + v4 upgrades — the corrupt row is skipped.
    const rows = await upgraded.exercises.toArray();
    expect(rows).toHaveLength(2);
    const airSquat = rows.find((r) => r.id === "ok");
    expect(airSquat?.movementPattern).toBe("squat"); // curated backfill applied
    const corrupt = rows.find((r) => r.id === "corrupt");
    expect(corrupt?.movementPattern ?? null).toBeNull();
    upgraded.close();
  });
});
