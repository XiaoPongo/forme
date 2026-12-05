import { describe, expect, it } from "vitest";
import {
  cardioByWeek,
  cardioPrs,
  compareCardioSessions,
  comparePeriods,
  distanceTrend,
  paceTrend,
  patternDistribution,
  sessionsByDate,
  volumeByWeek,
  weekStartOf,
  weeklyStreak,
} from "@/modules/analytics/compute";
import type { SessionGraph } from "@/modules/workout-engine/types";
import type { CardioSessionRecord } from "@/core/types/training";
import type { WorkoutExerciseRecord, WorkoutSessionRecord, WorkoutSetRecord } from "@/core/types/workout";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function set(partial: Partial<WorkoutSetRecord> & { id: string; sessionExerciseId: string }): WorkoutSetRecord {
  return {
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    setIndex: 0,
    weightKg: null,
    reps: null,
    rpe: null,
    rir: null,
    durationSeconds: null,
    distanceMeters: null,
    isWarmup: false,
    notes: null,
    completedAt: null,
    ...partial,
  } as WorkoutSetRecord;
}

function graph(partial: {
  id: string;
  localDate: string;
  exerciseIds: string[];
  sets?: Array<WorkoutSetRecord>;
}): SessionGraph {
  const session = {
    id: partial.id,
    createdAt: "",
    updatedAt: "",
    profileId: "p1",
    planId: "plan",
    dayIndex: 0,
    name: "Session",
    status: "completed" as const,
    startedAt: `${partial.localDate}T09:00:00.000Z`,
    endedAt: null,
    localDate: partial.localDate,
    utcOffsetMinutes: 0,
    pausedAt: null,
    pausedSeconds: 0,
    sessionNotes: null,
  } as unknown as WorkoutSessionRecord;
  const exercises = partial.exerciseIds.map((exerciseId, i) => ({
    id: `${partial.id}-e${i}`,
    createdAt: "",
    updatedAt: "",
    sessionId: partial.id,
    exerciseId,
    orderIndex: i,
    targetSets: 3,
    targetReps: "8-10",
    targetRestSeconds: 90,
    targetWeightKg: null,
    targetDurationSeconds: null,
    targetDistanceMeters: null,
    prescriptionNotes: null,
    substitutedForExerciseId: null,
  })) as unknown as WorkoutExerciseRecord[];
  const setsByExercise = new Map<string, WorkoutSetRecord[]>();
  for (const exerciseId of partial.exerciseIds) {
    setsByExercise.set(
      exerciseId,
      (partial.sets ?? []).filter((s) => s.sessionExerciseId === `${partial.id}-${exerciseId}`),
    );
  }
  return { session, exercises, setsByExercise };
}

function cardio(partial: Partial<CardioSessionRecord> & { id: string; activity: string }): CardioSessionRecord {
  return {
    createdAt: "",
    updatedAt: "",
    profileId: "p1",
    exerciseId: null,
    startedAt: "2026-01-06T08:00:00.000Z",
    durationMinutes: 30,
    distanceMeters: null,
    effort: null,
    localDate: "2026-01-06",
    utcOffsetMinutes: 0,
    notes: null,
    ...partial,
  } as CardioSessionRecord;
}

// ---------------------------------------------------------------------------

describe("analytics: strength aggregation", () => {
  it("weekStartOf maps ISO dates onto Mondays", () => {
    expect(weekStartOf("2026-01-03")).toBe("2025-12-29"); // Saturday → Monday
    expect(weekStartOf("2026-01-05")).toBe("2026-01-05"); // Monday → itself
    expect(weekStartOf("2026-01-11")).toBe("2026-01-05"); // Sunday → previous Monday
  });

  it("volumeByWeek aggregates only completed sets with weight×reps volume", () => {
    const g = graph({
      id: "s1",
      localDate: "2026-01-06",
      exerciseIds: ["ex1"],
      sets: [
        set({ id: "w1", sessionExerciseId: "s1-ex1", weightKg: 50, reps: 10, completedAt: "2026-01-06T09:05:00.000Z" }),
        set({ id: "w2", sessionExerciseId: "s1-ex1", weightKg: 50, reps: 8, completedAt: "2026-01-06T09:10:00.000Z" }),
        set({ id: "w3", sessionExerciseId: "s1-ex1", weightKg: null, reps: 15, completedAt: "2026-01-06T09:15:00.000Z" }), // bodyweight
      ],
    });
    const buckets = volumeByWeek([g]);
    expect(buckets).toHaveLength(1);
    expect(buckets[0]).toMatchObject({ weekStart: "2026-01-05", sets: 3, reps: 33, sessions: 1 });
    expect(buckets[0]!.volumeKg).toBe(50 * 10 + 50 * 8); // bodyweight set adds no volume
    // Skipped sets are absent from storage by design — nothing to filter.
  });

  it("patternDistribution counts completed sets per pattern with an uncategorised bucket", () => {
    const g = graph({
      id: "s1",
      localDate: "2026-01-06",
      exerciseIds: ["ex1", "ex2"],
      sets: [
        set({ id: "w1", sessionExerciseId: "s1-ex1", completedAt: "x" }),
        set({ id: "w2", sessionExerciseId: "s1-ex2", completedAt: "x" }),
      ],
    });
    const patterns = new Map([
      ["ex1", "squat" as const],
      ["ex2", null],
    ]);
    expect(patternDistribution([g], patterns)).toEqual([
      { pattern: "squat", sets: 1 },
      { pattern: "uncategorised", sets: 1 },
    ]);
  });

  it("sessionsByDate counts per local date", () => {
    const g1 = graph({ id: "s1", localDate: "2026-01-06", exerciseIds: ["ex1"] });
    const g2 = graph({ id: "s2", localDate: "2026-01-06", exerciseIds: ["ex1"] });
    const g3 = graph({ id: "s3", localDate: "2026-01-07", exerciseIds: ["ex1"] });
    const byDate = sessionsByDate([g1, g2, g3]);
    expect(byDate.get("2026-01-06")).toBe(2);
    expect(byDate.get("2026-01-07")).toBe(1);
  });

  it("weeklyStreak counts consecutive active weeks and stays neutral about gaps", () => {
    const buckets = volumeByWeek([
      graph({ id: "s1", localDate: "2026-01-05", exerciseIds: ["ex1"] }),
      graph({ id: "s2", localDate: "2026-01-12", exerciseIds: ["ex1"] }),
      graph({ id: "s3", localDate: "2026-01-19", exerciseIds: ["ex1"] }),
    ]);
    expect(weeklyStreak(buckets)).toBe(3);
    // A missed week in the middle breaks the streak at the most recent run.
    const withGap = volumeByWeek([
      graph({ id: "s1", localDate: "2026-01-05", exerciseIds: ["ex1"] }),
      graph({ id: "s2", localDate: "2026-01-19", exerciseIds: ["ex1"] }),
    ]);
    expect(weeklyStreak(withGap)).toBe(1);
    expect(weeklyStreak([])).toBe(0);
  });

  it("comparePeriods returns null when both windows are empty", () => {
    expect(comparePeriods("Volume", 0, 0, "kg")).toBeNull();
    expect(comparePeriods("Volume", 1200, 0, "kg")).toEqual({
      label: "Volume", current: 1200, previous: 0, unit: "kg",
    });
  });
});

describe("analytics: cardio (activity-scoped only)", () => {
  it("cardioPrs finds activity-scoped bests", () => {
    const prs = cardioPrs([
      cardio({ id: "c1", activity: "running", durationMinutes: 30, distanceMeters: 5000 }),
      cardio({ id: "c2", activity: "running", durationMinutes: 28, distanceMeters: 5000 }),
      cardio({ id: "c3", activity: "running", durationMinutes: 40, distanceMeters: 7000 }),
      cardio({ id: "c4", activity: "rowing", durationMinutes: 20, distanceMeters: null }),
    ]);
    const running = prs.find((p) => p.activity === "running")!;
    expect(running.bestDistanceMeters).toBe(7000);
    expect(running.bestDurationMinutes).toBe(40);
    // Best pace: 28 min / 5 km = 336 s/km
    expect(running.bestPaceSecPerKm).toBe(336);
    expect(running.sessions).toBe(3);
    const rowing = prs.find((p) => p.activity === "rowing")!;
    expect(rowing.bestDistanceMeters).toBeNull();
    expect(rowing.bestPaceSecPerKm).toBeNull();
  });

  it("paceTrend and distanceTrend are chronological and activity-scoped", () => {
    const sessions = [
      cardio({ id: "c2", activity: "running", startedAt: "2026-01-08T08:00:00.000Z", durationMinutes: 28, distanceMeters: 5000, localDate: "2026-01-08" }),
      cardio({ id: "c1", activity: "running", startedAt: "2026-01-06T08:00:00.000Z", durationMinutes: 30, distanceMeters: 5000, localDate: "2026-01-06" }),
      cardio({ id: "c3", activity: "cycling", startedAt: "2026-01-07T08:00:00.000Z", durationMinutes: 45, distanceMeters: 20000, localDate: "2026-01-07" }),
    ];
    const pace = paceTrend(sessions, "running");
    expect(pace.map((p) => p.startedAt)).toEqual([
      "2026-01-06T08:00:00.000Z",
      "2026-01-08T08:00:00.000Z",
    ]);
    expect(pace[0]!.paceSecPerKm).toBe(360);
    expect(distanceTrend(sessions, "running").every((d) => d.distanceMeters === 5000)).toBe(true);
  });

  it("compareCardioSessions never compares different activities", () => {
    const run = cardio({ id: "c1", activity: "running", durationMinutes: 30, distanceMeters: 5000 });
    const ride = cardio({ id: "c2", activity: "cycling", durationMinutes: 45, distanceMeters: 20000 });
    expect(compareCardioSessions(run, ride)).toEqual([]);
    const run2 = cardio({ id: "c3", activity: "running", durationMinutes: 28, distanceMeters: 5000 });
    const cmp = compareCardioSessions(run, run2);
    expect(cmp.map((c) => c.label)).toEqual(["Duration", "Distance", "Pace"]);
    expect(cmp[0]).toEqual({ label: "Duration", current: 28, previous: 30, unit: "min" });
  });

  it("cardioByWeek buckets sessions per Monday week", () => {
    const buckets = cardioByWeek([
      cardio({ id: "c1", activity: "running", localDate: "2026-01-06" }),
      cardio({ id: "c2", activity: "rowing", localDate: "2026-01-08" }),
    ]);
    expect(buckets).toEqual([{ weekStart: "2026-01-05", volumeKg: 0, sets: 0, reps: 0, sessions: 2 }]);
  });
});
