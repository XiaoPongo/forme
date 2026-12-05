import { describe, expect, it } from "vitest";
import {
  exerciseCatalogueInputSchema,
  profileInputSchema,
  profileUpdateSchema,
  transferEnvelopeSchema,
  userEquipmentInputSchema,
  weightEntryInputSchema,
  workoutSessionInputSchema,
} from "@/core/validation";

describe("Zod boundaries", () => {
  it("profile: accepts a valid minimal profile", () => {
    const parsed = profileInputSchema.parse({ name: "Ana", unitSystem: "metric" });
    expect(parsed.name).toBe("Ana");
  });

  it("profile: rejects bad names, units and heights", () => {
    expect(() => profileInputSchema.parse({ name: "", unitSystem: "metric" })).toThrow();
    expect(() =>
      profileInputSchema.parse({ name: "Ana", unitSystem: "stones" }),
    ).toThrow();
    expect(() =>
      profileInputSchema.parse({ name: "Ana", unitSystem: "metric", heightCm: 30 }),
    ).toThrow();
    expect(() =>
      profileInputSchema.parse({ name: "Ana", unitSystem: "metric", birthDate: "25-11-2026" }),
    ).toThrow();
  });

  it("profile update: partial and still strict", () => {
    expect(profileUpdateSchema.parse({ unitSystem: "imperial" })).toEqual({
      unitSystem: "imperial",
    });
    expect(() => profileUpdateSchema.parse({ heightCm: 999 })).toThrow();
  });

  it("equipment: user equipment requires a slug-shaped identifier", () => {
    expect(() =>
      userEquipmentInputSchema.parse({ name: "Barbell", slug: "Barbell!", category: "free_weights" }),
    ).toThrow();
    expect(() =>
      userEquipmentInputSchema.parse({ name: "Barbell", slug: "barbell", category: "free_weights" }),
    ).not.toThrow();
  });

  it("weight entry: bounded values and date shape", () => {
    expect(() =>
      weightEntryInputSchema.parse({
        profileId: "x",
        localDate: "2026-02-30",
        utcOffsetMinutes: 330,
        weightKg: 75,
      }),
    ).toThrow();
    expect(() =>
      weightEntryInputSchema.parse({
        profileId: "x",
        localDate: "2026-11-25",
        utcOffsetMinutes: 330,
        weightKg: 75,
        source: "telepathy",
      }),
    ).toThrow();
  });

  it("workout session: bounded exercise list and offsets", () => {
    const base = { profileId: "p1", name: "Day 1", localDate: "2026-11-25", utcOffsetMinutes: 0 };
    expect(() => workoutSessionInputSchema.parse({ ...base, exercises: [] })).toThrow();
    expect(() =>
      workoutSessionInputSchema.parse({ ...base, utcOffsetMinutes: 900, exercises: [{ exerciseId: "e" }] }),
    ).toThrow();
    expect(() =>
      workoutSessionInputSchema.parse({ ...base, exercises: [{ exerciseId: "e", orderIndex: 0 }] }),
    ).not.toThrow();
  });

  it("exercise catalogue input: attribution required on media, source required", () => {
    const base = {
      name: "X",
      slug: "x",
      description: null,
      category: "strength" as const,
      forceType: null,
      mechanic: null,
      difficulty: null,
      bodyPart: null,
      primaryMuscles: [],
      secondaryMuscles: [],
      equipmentSlugs: [],
      goals: [],
      tags: [],
      instructions: [],
      isUnilateral: null,
      isBodyweight: null,
      movementPattern: null,
      exerciseType: "compound_strength" as const,
      impactLevel: null,
      progressionFamily: null,
      sourceMeta: null,
      source: "repdb",
      sourceId: "x",
      sourceLicense: null,
      media: [],
    };
    expect(exerciseCatalogueInputSchema.parse(base).source).toBe("repdb");
    expect(() =>
      exerciseCatalogueInputSchema.parse({ ...base, media: [{ kind: "image", variant: "start", remoteUrl: "https://x", mimeType: null, attribution: "" }] }),
    ).toThrow();
  });

  it("transfer envelope: strict shape, unknown top-level keys rejected", () => {
    expect(() =>
      transferEnvelopeSchema.parse({
        app: { name: "FORME", schemaVersion: 1, exportedAt: "2026-11-25T00:00:00.000Z" },
        data: { profiles: [] },
      }),
    ).not.toThrow();
    expect(() =>
      transferEnvelopeSchema.parse({
        app: { name: "OtherApp", schemaVersion: 1, exportedAt: "2026-11-25T00:00:00.000Z" },
        data: {},
      }),
    ).toThrow();
    expect(() =>
      transferEnvelopeSchema.parse({
        app: { name: "FORME", schemaVersion: 1, exportedAt: "2026-11-25T00:00:00.000Z" },
        data: {},
        extra: true,
      }),
    ).toThrow();
  });
});
