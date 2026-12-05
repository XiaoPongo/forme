import { describe, expect, it } from "vitest";
import {
  coverageObservation,
  deloadSuggestion,
  recoveryObservation,
  scheduleObservation,
  volumeTrendObservation,
} from "@/modules/workout-engine/coach-rules";
import type { RecoveryEntryRecord } from "@/core/types/wellbeing";

function recovery(partial: Partial<RecoveryEntryRecord>): RecoveryEntryRecord {
  return {
    id: "r1",
    createdAt: "",
    updatedAt: "",
    profileId: "p1",
    localDate: "2026-01-06",
    utcOffsetMinutes: 0,
    soreness: null,
    fatigue: null,
    motivation: null,
    stress: null,
    note: null,
    ...partial,
  } as RecoveryEntryRecord;
}

const NOW = new Date("2026-01-07T10:00:00.000Z").getTime();

describe("coach rule: volume trend", () => {
  it("stays quiet below three weeks of data", () => {
    expect(volumeTrendObservation([10, 12])).toBeNull();
  });

  it("stays quiet on small fluctuations (noise, not trend)", () => {
    expect(volumeTrendObservation([10, 12, 11])).toBeNull();
  });

  it("reports only ≥30% swings with the data that supports it", () => {
    const rule = volumeTrendObservation([10, 10, 16]);
    expect(rule?.kind).toBe("volume.trend");
    expect(rule?.payload).toMatchObject({ current: 16, mean: 10 });
    expect(rule?.message).toContain("60%");
  });
});

describe("coach rule: coverage gap", () => {
  it("stays quiet with fewer than two sessions in the week", () => {
    expect(coverageObservation(["squat", "hinge"], new Set(["squat"]), 1)).toBeNull();
  });

  it("reports partially missing patterns only", () => {
    const rule = coverageObservation(["squat", "hinge", "pull"], new Set(["squat", "pull"]), 2);
    expect(rule?.kind).toBe("coverage.gap");
    expect(rule?.payload).toMatchObject({ missing: ["hinge"] });
  });

  it("stays quiet when nothing was trained (covered by consistency rule)", () => {
    expect(coverageObservation(["squat"], new Set(), 2)).toBeNull();
  });
});

describe("coach rule: recovery observation", () => {
  it("never comments on stale check-ins", () => {
    expect(recoveryObservation(recovery({ localDate: "2026-01-01", soreness: 5 }), NOW)).toBeNull();
  });

  it("stays quiet on moderate ratings", () => {
    expect(recoveryObservation(recovery({ localDate: "2026-01-06", soreness: 2, fatigue: 3 }), NOW)).toBeNull();
  });

  it("gives a descriptive tip — never a diagnosis or automatic change — on high entries", () => {
    const rule = recoveryObservation(recovery({ localDate: "2026-01-06", soreness: 5, fatigue: 2 }), NOW);
    expect(rule?.kind).toBe("recovery.observe");
    expect(rule?.severity).toBe("tip");
    expect(rule?.message).toContain("does not change automatically");
    expect(rule?.message).toContain("not a diagnosis");
  });
});

describe("coach rule: deload suggestion", () => {
  it("stays quiet below three consecutive top weeks or six sessions", () => {
    expect(deloadSuggestion(2, 12)).toBeNull();
    expect(deloadSuggestion(4, 4)).toBeNull();
  });

  it("suggests a consideration with an explicit-action message", () => {
    const rule = deloadSuggestion(3, 8);
    expect(rule?.kind).toBe("deload.consider");
    expect(rule?.severity).toBe("tip");
    expect(rule?.message).toContain("explicit action");
  });
});

describe("coach rule: schedule observation", () => {
  it("stays quiet when cadence is being met", () => {
    expect(scheduleObservation([3, 3], 3)).toBeNull();
  });

  it("stays quiet on zero weeks (consistency.missed covers that)", () => {
    expect(scheduleObservation([0, 1], 3)).toBeNull();
  });

  it("offers non-judgemental options when under cadence two weeks running", () => {
    const rule = scheduleObservation([1, 2], 3);
    expect(rule?.kind).toBe("schedule.observe");
    expect(rule?.message).toContain("still maintain strength");
    expect(rule?.message).not.toMatch(/guilt|failed|behind/i);
  });
});
