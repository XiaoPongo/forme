import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFormeDatabase, FormeDatabase } from "@/lib/db/dexie";
import { createFormeRepositories, type FormeRepositories } from "@/lib/repositories";

let counter = 0;

const SESSION_INPUT = (profileId: string) => ({
  profileId,
  name: "Upper body",
  localDate: "2026-11-25",
  utcOffsetMinutes: 330,
  exercises: [
    { exerciseId: "ex-1", orderIndex: 0, targetSets: 3 },
    { exerciseId: "ex-2", orderIndex: 1 },
  ],
});

describe("WorkoutRepository", () => {
  let db: FormeDatabase;
  let repos: FormeRepositories;
  let profileId: string;

  beforeEach(async () => {
    db = createFormeDatabase(`forme-workouts-${++counter}`);
    repos = createFormeRepositories(db);
    profileId = (await repos.profiles.create({ name: "Lifter", unitSystem: "metric" })).id;
  });

  afterEach(() => {
    db.close();
  });

  it("creates a session with its exercises in ONE transaction", async () => {
    const { session, exercises } = await repos.workouts.createSession(SESSION_INPUT(profileId));
    expect(session.status).toBe("active");
    expect(session.localDate).toBe("2026-11-25");
    expect(session.utcOffsetMinutes).toBe(330);
    expect(exercises.map((e) => e.orderIndex)).toEqual([0, 1]);
    expect((await db.workoutSessions.count()) === 1).toBe(true);
    expect((await db.workoutExercises.count()) === 2).toBe(true);
  });

  it("rolls back completely when the input is invalid", async () => {
    await expect(
      repos.workouts.createSession({
        profileId,
        name: "",
        localDate: "2026-13-45",
        utcOffsetMinutes: 330,
        exercises: [],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(await db.workoutSessions.count()).toBe(0);
    expect(await db.workoutExercises.count()).toBe(0);
  });

  it("retrieves a session with exercises ordered by orderIndex", async () => {
    const { session } = await repos.workouts.createSession(SESSION_INPUT(profileId));
    const loaded = await repos.workouts.getSession(session.id);
    expect(loaded?.session.id).toBe(session.id);
    expect(loaded?.exercises).toHaveLength(2);
    expect(loaded?.exercises[0]?.exerciseId).toBe("ex-1");
  });

  it("lists sessions newest first and filters by status", async () => {
    const a = await repos.workouts.createSession({ ...SESSION_INPUT(profileId), name: "A" });
    await repos.workouts.completeSession(a.session.id);
    // "B" stays active — its variable was unused, the creation is not.
    await repos.workouts.createSession({ ...SESSION_INPUT(profileId), name: "B" });

    const all = await repos.workouts.listSessions(profileId);
    expect(all.map((s) => s.name)).toEqual(["B", "A"]);

    const active = await repos.workouts.listSessions(profileId, { status: "active" });
    expect(active.map((s) => s.name)).toEqual(["B"]);
  });

  it("completes and abandons sessions with an end time, never deleting", async () => {
    const { session } = await repos.workouts.createSession(SESSION_INPUT(profileId));
    const completed = await repos.workouts.completeSession(session.id, "2026-11-25T18:00:00.000Z");
    expect(completed.status).toBe("completed");
    expect(completed.endedAt).toBe("2026-11-25T18:00:00.000Z");

    const abandoned = await repos.workouts.abandonSession(completed.id);
    expect(abandoned.status).toBe("abandoned");
    expect(await db.workoutSessions.count()).toBe(1);
  });

  it("throws NOT_FOUND when transitioning a missing session", async () => {
    await expect(repos.workouts.completeSession("missing")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
