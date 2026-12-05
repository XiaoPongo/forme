import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFormeDatabase, FormeDatabase } from "@/lib/db/dexie";
import { createFormeRepositories, type FormeRepositories } from "@/lib/repositories";

let counter = 0;

describe("ProfileRepository", () => {
  let db: FormeDatabase;
  let repos: FormeRepositories;

  beforeEach(() => {
    db = createFormeDatabase(`forme-profile-${++counter}`);
    repos = createFormeRepositories(db);
  });

  afterEach(() => {
    db.close();
  });

  it("creates a profile and makes it current", async () => {
    const profile = await repos.profiles.create({ name: "Ana", unitSystem: "metric" });
    expect(profile.id).toBeTruthy();
    expect(await repos.profiles.getCurrentId()).toBe(profile.id);
    const current = await repos.profiles.getCurrent();
    expect(current?.name).toBe("Ana");
  });

  it("can create without switching the current profile", async () => {
    const first = await repos.profiles.create({ name: "First", unitSystem: "metric" });
    const second = await repos.profiles.create(
      { name: "Second", unitSystem: "imperial" },
      { makeCurrent: false },
    );
    expect(await repos.profiles.getCurrentId()).toBe(first.id);
    expect(second.id).not.toBe(first.id);
  });

  it("lists profiles in creation order", async () => {
    await repos.profiles.create({ name: "A", unitSystem: "metric" });
    await repos.profiles.create({ name: "B", unitSystem: "metric" }, { makeCurrent: false });
    const list = await repos.profiles.list();
    expect(list.map((p) => p.name)).toEqual(["A", "B"]);
  });

  it("updates a profile and bumps updatedAt", async () => {
    const profile = await repos.profiles.create({ name: "Old", unitSystem: "metric" });
    const updated = await repos.profiles.update(profile.id, { name: "New", unitSystem: "imperial" });
    expect(updated.name).toBe("New");
    expect(updated.updatedAt >= profile.updatedAt).toBe(true);
    expect(updated.createdAt).toBe(profile.createdAt);
  });

  it("rejects invalid updates without touching stored data", async () => {
    const profile = await repos.profiles.create({ name: "Keep", unitSystem: "metric" });
    await expect(repos.profiles.update(profile.id, { heightCm: 20 })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    const unchanged = await repos.profiles.get(profile.id);
    expect(unchanged.heightCm ?? null).toBeNull();
  });

  it("throws NOT_FOUND for a missing profile", async () => {
    await expect(repos.profiles.get("no-such-id")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("validates the current profile id setting (corrupt value rejected)", async () => {
    await db.appSettings.put({ key: "profile.currentProfileId", value: "not-a-uuid", updatedAt: new Date().toISOString() });
    await expect(repos.profiles.getCurrentId()).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });
});
