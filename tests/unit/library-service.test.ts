import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFormeDatabase, FormeDatabase } from "@/lib/db/dexie";
import { createFormeRepositories, type FormeRepositories } from "@/lib/repositories";
import {
  getCatalogueStatus,
  getExerciseDetail,
  loadLibrary,
  runCatalogueImport,
} from "@/modules/exercises";
import { parseRepdbEnvelope } from "@/modules/exercises";
import type { ExerciseSourceAdapter } from "@/modules/exercises";
import { REPODB_MEDIA_ATTRIBUTION } from "@/core/constants/repdb";

/**
 * Phase 2 library service: catalogue status, the full import workflow
 * (injectable adapter), library loading and detail resolution.
 */

let counter = 0;

function repdbEntry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "ab-wheel-rollout",
    name_en: "Ab Wheel Rollout",
    description_en: "A core exercise.",
    category: "strength",
    mechanic: "compound",
    difficulty: "intermediate",
    body_part: "waist",
    equipment: "ab_wheel",
    primary_muscles: ["rectus_abdominis"],
    secondary_muscles: ["obliques"],
    instructions_en: ["Kneel and hold the wheel.", "Roll forward under control."],
    images: {
      flat: {
        start: "images/flat/ab-wheel-rollout-start.webp",
        peak: "images/flat/ab-wheel-rollout-peak.webp",
      },
    },
    ...overrides,
  };
}

function envelope(exercises: Record<string, unknown>[]): unknown {
  return {
    name: "RepDB Exercise Dataset",
    homepage: "https://exercise-dataset.com",
    license: "RepDB Free Tier License (v1.0)",
    schema_version: 3,
    count: exercises.length,
    exercises,
  };
}

function fakeAdapter(json: unknown): ExerciseSourceAdapter {
  return {
    id: "repdb",
    displayName: "RepDB",
    catalogueUrl: "fixture://catalogue.json",
    license: {
      name: "RepDB Free Tier License (v1.0)",
      url: "https://github.com/RepDB/exercise-dataset/blob/main/LICENSE-DATA.md",
      attributionRequired: true,
    },
    async fetchCatalogue() {
      return {
        sourceId: "repdb",
        url: "fixture://catalogue.json",
        schemaVersion: 3,
        envelope: parseRepdbEnvelope(json),
        fetchedAt: new Date().toISOString(),
        bytes: 42,
      };
    },
  };
}

describe("exercise library service (Phase 2)", () => {
  let db: FormeDatabase;
  let repos: FormeRepositories;

  beforeEach(() => {
    db = createFormeDatabase(`forme-library-${++counter}`);
    repos = createFormeRepositories(db);
  });

  afterEach(() => {
    db.close();
  });

  it("reports an empty (not-imported) status before any import", async () => {
    const status = await getCatalogueStatus(repos);
    expect(status.imported).toBe(false);
    expect(status.meta).toBeNull();
    expect(status.exerciseCount).toBe(0);
    expect(status.mediaCount).toBe(0);
    expect(status.deprecatedCount).toBe(0);
  });

  it("runs the full import workflow through an injectable adapter", async () => {
    const { result, status } = await runCatalogueImport(
      repos,
      fakeAdapter(
        envelope([
          repdbEntry(),
          repdbEntry({
            id: "burpee",
            name_en: "Burpee",
            category: "cardio",
            body_part: "full body",
            equipment: undefined,
          }),
        ]),
      ),
    );

    expect(result.created).toBe(2);
    expect(result.processedCount).toBe(2);
    expect(result.envelopeCount).toBe(2);
    expect(result.mediaRows).toBe(4); // both fixture entries carry start + peak
    expect(result.provenanceWritten).toBe(true);

    expect(status.imported).toBe(true);
    expect(status.exerciseCount).toBe(2);
    expect(status.mediaCount).toBe(4);
    expect(status.deprecatedCount).toBe(0);
    expect(status.meta?.source).toBe("repdb");
    expect(status.meta?.schemaVersion).toBe(3);
    expect(status.meta?.exerciseCount).toBe(2);
  });

  it("flags entries that disappeared on refresh (deprecated counting)", async () => {
    await runCatalogueImport(repos, fakeAdapter(envelope([repdbEntry(), repdbEntry({ id: "burpee", name_en: "Burpee", category: "cardio" })])));
    await runCatalogueImport(repos, fakeAdapter(envelope([repdbEntry()])));

    const status = await getCatalogueStatus(repos);
    expect(status.imported).toBe(true);
    expect(status.exerciseCount).toBe(2); // never deleted
    expect(status.deprecatedCount).toBe(1); // burpee disappeared from the source

    const library = await loadLibrary(repos);
    expect(library.exercises.map((e) => e.slug)).toEqual(["ab-wheel-rollout"]); // deprecated hidden
  });

  it("loads the library sorted by name with catalogue equipment", async () => {
    await runCatalogueImport(
      repos,
      fakeAdapter(
        envelope([
          repdbEntry({ id: "zulu-test", name_en: "Zulu Press" }),
          repdbEntry({ id: "ab-wheel-rollout" }),
          repdbEntry({ id: "air-squat", name_en: "Air Squat" }),
        ]),
      ),
    );

    const library = await loadLibrary(repos);
    expect(library.exercises.map((e) => e.name)).toEqual([
      "Ab Wheel Rollout",
      "Air Squat",
      "Zulu Press",
    ]);
    expect(library.equipment.map((eq) => eq.slug)).toContain("ab_wheel");
    expect(library.status.imported).toBe(true);
  });

  it("resolves the detail view: media order, equipment names, attribution", async () => {
    await runCatalogueImport(repos, fakeAdapter(envelope([repdbEntry()])));

    const detail = await getExerciseDetail(repos, "ab-wheel-rollout");
    expect(detail).not.toBeNull();
    expect(detail!.exercise.name).toBe("Ab Wheel Rollout");
    expect(detail!.media.map((m) => m.variant)).toEqual(["start", "peak"]); // deterministic order
    expect(detail!.media.every((m) => m.localCacheKey === null)).toBe(true); // not cached yet
    expect(detail!.media.every((m) => m.attribution === REPODB_MEDIA_ATTRIBUTION)).toBe(true);
    expect(detail!.equipment.map((eq) => eq.name)).toEqual(["Ab wheel"]);

    expect(await getExerciseDetail(repos, "does-not-exist")).toBeNull();
  });

  it("resolves absolute image URLs against the RepDB images base", async () => {
    await runCatalogueImport(repos, fakeAdapter(envelope([repdbEntry()])));
    const detail = await getExerciseDetail(repos, "ab-wheel-rollout");
    expect(detail!.media[0]!.remoteUrl).toBe(
      "https://raw.githubusercontent.com/RepDB/exercise-dataset/main/images/flat/ab-wheel-rollout-start.webp",
    );
  });
});
