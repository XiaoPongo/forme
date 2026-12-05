import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFormeDatabase, FormeDatabase } from "@/lib/db/dexie";
import { createFormeRepositories, type FormeRepositories } from "@/lib/repositories";

let counter = 0;

describe("MeasurementRepository", () => {
  let db: FormeDatabase;
  let repos: FormeRepositories;
  let profileId: string;

  beforeEach(async () => {
    db = createFormeDatabase(`forme-measurements-${++counter}`);
    repos = createFormeRepositories(db);
    profileId = (await repos.profiles.create({ name: "M", unitSystem: "metric" })).id;
  });

  afterEach(() => {
    db.close();
  });

  it("adds a weight entry and retrieves it by day", async () => {
    await repos.measurements.addWeightEntry({
      profileId,
      localDate: "2026-11-25",
      utcOffsetMinutes: 330,
      weightKg: 74.5,
    });
    const entry = await repos.measurements.getWeightEntry(profileId, "2026-11-25");
    expect(entry?.weightKg).toBe(74.5);
    expect(entry?.source).toBe("manual");
  });

  it("re-logging the same day UPDATES the entry (per-day upsert, no duplicates)", async () => {
    await repos.measurements.addWeightEntry({
      profileId,
      localDate: "2026-11-25",
      utcOffsetMinutes: 330,
      weightKg: 74.5,
    });
    const updated = await repos.measurements.addWeightEntry({
      profileId,
      localDate: "2026-11-25",
      utcOffsetMinutes: 330,
      weightKg: 74.2,
      note: "after breakfast",
    });
    expect(updated.weightKg).toBe(74.2);
    expect((await db.weightEntries.count()) === 1).toBe(true);
    const list = await repos.measurements.listWeightEntries(profileId);
    expect(list).toHaveLength(1);
    expect(list[0]?.note).toBe("after breakfast");
  });

  it("keeps separate days separate and lists newest first", async () => {
    await repos.measurements.addWeightEntry({
      profileId,
      localDate: "2026-11-24",
      utcOffsetMinutes: 330,
      weightKg: 75.0,
    });
    await repos.measurements.addWeightEntry({
      profileId,
      localDate: "2026-11-25",
      utcOffsetMinutes: 330,
      weightKg: 74.5,
    });
    const list = await repos.measurements.listWeightEntries(profileId);
    expect(list.map((e) => e.localDate)).toEqual(["2026-11-25", "2026-11-24"]);
  });

  it("rejects implausible weights", async () => {
    await expect(
      repos.measurements.addWeightEntry({
        profileId,
        localDate: "2026-11-25",
        utcOffsetMinutes: 330,
        weightKg: 900,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("stores body measurements and body-fat entries", async () => {
    await repos.measurements.addBodyMeasurement({
      profileId,
      localDate: "2026-11-25",
      utcOffsetMinutes: 330,
      site: "chest",
      valueCm: 98.2,
    });
    await repos.measurements.addBodyFatEntry({
      profileId,
      localDate: "2026-11-25",
      utcOffsetMinutes: 330,
      method: "caliper",
      bodyFatPercent: 15.5,
    });
    expect((await repos.measurements.listBodyMeasurements(profileId, "chest"))[0]?.valueCm).toBe(98.2);
    expect((await repos.measurements.listBodyFatEntries(profileId))[0]?.method).toBe("caliper");
  });

  it("rejects a bad site slug", async () => {
    await expect(
      repos.measurements.addBodyMeasurement({
        profileId,
        localDate: "2026-11-25",
        utcOffsetMinutes: 330,
        site: "Chest!",
        valueCm: 100,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });
});
