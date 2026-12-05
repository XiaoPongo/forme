import { describe, expect, it } from "vitest";
import {
  currentLocalDay,
  formatUtcOffset,
  localDateFor,
  utcOffsetMinutesNow,
} from "@/core/domain/day";
import {
  cmToInch,
  displayLength,
  displayVolume,
  displayWeight,
  flozToMl,
  inchToCm,
  kgToLb,
  lbToKg,
  mlToFloz,
} from "@/core/domain/units";
import { createBaseRecord, touchRecord } from "@/core/domain/record";
import { cn } from "@/lib/utils/cn";

describe("day helpers", () => {
  it("computes the local date for a UTC instant + offset", () => {
    // 2026-11-25T20:00Z is 2026-11-26 in IST (+330) and 2026-11-25 in London (0).
    const instant = new Date("2026-11-25T20:00:00.000Z");
    expect(localDateFor(instant, 330)).toBe("2026-11-26");
    expect(localDateFor(instant, 0)).toBe("2026-11-25");
    expect(localDateFor(instant, -600)).toBe("2026-11-25"); // UTC-10: early 25th
  });

  it("formats offsets as UTC±HH:MM", () => {
    expect(formatUtcOffset(330)).toBe("UTC+05:30");
    expect(formatUtcOffset(-300)).toBe("UTC-05:00");
    expect(formatUtcOffset(0)).toBe("UTC+00:00");
  });

  it("currentLocalDay returns consistent pair", () => {
    const { localDate, utcOffsetMinutes } = currentLocalDay(new Date("2026-11-25T12:00:00.000Z"));
    expect(utcOffsetMinutes).toBe(utcOffsetMinutesNow(new Date("2026-11-25T12:00:00.000Z")));
    expect(localDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("unit conversions", () => {
  it("converts kg ↔ lb round-trip within rounding", () => {
    expect(kgToLb(80)).toBe(176.4);
    expect(lbToKg(176.4)).toBeCloseTo(80, 1);
    expect(lbToKg(kgToLb(63.5))).toBeCloseTo(63.5, 1);
  });

  it("converts cm ↔ inch", () => {
    expect(cmToInch(100)).toBe(39.4);
    expect(inchToCm(39.4)).toBeCloseTo(100, 0);
  });

  it("converts ml ↔ fl oz", () => {
    expect(mlToFloz(500)).toBe(16.9);
    expect(flozToMl(mlToFloz(500))).toBeCloseTo(500, -1);
  });

  it("display helpers respect the unit system", () => {
    expect(displayWeight(80, "metric")).toEqual({ value: 80, unit: "kg" });
    expect(displayWeight(80, "imperial")).toEqual({ value: 176.4, unit: "lb" });
    expect(displayLength(50, "imperial")).toEqual({ value: 19.7, unit: "in" });
    expect(displayVolume(250, "metric")).toEqual({ value: 250, unit: "ml" });
  });
});

describe("record helpers", () => {
  it("creates base records with ids and stamps", () => {
    const rec = createBaseRecord("2026-11-25T00:00:00.000Z", "fixed-id");
    expect(rec.id).toBe("fixed-id");
    expect(rec.createdAt).toBe("2026-11-25T00:00:00.000Z");
    expect(rec.updatedAt).toBe(rec.createdAt);
  });

  it("touchRecord copies and bumps updatedAt without mutating", () => {
    const rec = createBaseRecord("2026-11-25T00:00:00.000Z", "id") as { id: string; createdAt: string; updatedAt: string };
    const next = touchRecord(rec, "2026-11-26T00:00:00.000Z");
    expect(next.updatedAt).toBe("2026-11-26T00:00:00.000Z");
    expect(rec.updatedAt).toBe("2026-11-25T00:00:00.000Z");
    expect(next).not.toBe(rec);
  });
});

describe("cn utility", () => {
  it("merges and resolves tailwind conflicts", () => {
    expect(cn("px-2", "py-1", false && "hidden")).toBe("px-2 py-1");
    expect(cn("px-2", "px-4")).toBe("px-4");
  });
});
