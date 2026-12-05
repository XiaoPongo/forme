import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { REPODB_SOURCE } from "@/core/constants/repdb";
import { createFormeDatabase, FormeDatabase } from "@/lib/db/dexie";
import { createFormeRepositories, type FormeRepositories } from "@/lib/repositories";
import { importRepdbCatalogue } from "@/modules/exercises";
import { mapRawRepdbEntry, mapRepdbExercise } from "@/modules/exercises/adapter/repdb/repdb.mapper";
import { parseRepdbEnvelope } from "@/modules/exercises/adapter/repdb/repdb.schema";

/**
 * Fixture copied from the LIVE dataset (https://exercise-dataset.com/exercises.json,
 * schema_version 3) — ab-wheel-rollout, trimmed to the fields under test.
 */
const FIXTURE_ENTRY = {
  id: "ab-wheel-rollout",
  name_en: "Ab Wheel Rollout",
  name_de: "Bauchroller",
  description_en: "A core exercise rolling a wheel forward and back.",
  category: "strength",
  force_type: "pull",
  mechanic: "compound",
  difficulty: "intermediate",
  equipment: "ab_wheel",
  body_part: "core",
  primary_muscles: ["rectus_abdominis", "transverse_abdominis"],
  secondary_muscles: ["anterior_deltoid", "obliques"],
  goals: ["hypertrophy", "strength"],
  tags: ["core"],
  is_unilateral: false,
  is_bodyweight: false,
  instructions_en: ["Kneel and hold the wheel.", "Roll forward with a braced core."],
  images: {
    flat: {
      start: "images/flat/ab-wheel-rollout-start.webp",
      peak: "images/flat/ab-wheel-rollout-peak.webp",
    },
  },
};

const FIXTURE_ENVELOPE = {
  name: "RepDB Exercise Dataset (free tier)",
  homepage: "https://repdb.co",
  license: "other (see LICENSE-DATA.md)",
  schema_version: 3,
  count: 1,
  exercises: [FIXTURE_ENTRY],
};

let counter = 0;

describe("RepDB adapter", () => {
  describe("mapper", () => {
    it("maps a real dataset entry to the FORME catalogue input", () => {
      const mapped = mapRepdbExercise(FIXTURE_ENTRY);
      expect(mapped.name).toBe("Ab Wheel Rollout");
      expect(mapped.slug).toBe("ab-wheel-rollout");
      expect(mapped.category).toBe("strength");
      expect(mapped.forceType).toBe("pull");
      expect(mapped.equipmentSlugs).toEqual(["ab_wheel"]);
      expect(mapped.instructions).toHaveLength(2);
      expect(mapped.source).toBe(REPODB_SOURCE.id);
      expect(mapped.sourceLicense).toContain("RepDB");
      expect(mapped.media.map((m) => m.variant)).toEqual(["start", "peak"]);
      expect(mapped.media[0]?.remoteUrl).toBe(
        "https://raw.githubusercontent.com/RepDB/exercise-dataset/main/images/flat/ab-wheel-rollout-start.webp",
      );
      expect(mapped.media[0]?.attribution).toContain("RepDB");
      // Phase 1.1: source facts + deterministic FORME taxonomy
      expect(mapped.description).toContain("core exercise");
      expect(mapped.isUnilateral).toBe(false);
      expect(mapped.isBodyweight).toBe(false);
      // Phase 2B: the ab wheel rollout IS classified — by the reviewed curated
      // map (explicit entries from the live dataset), not by guessing.
      expect(mapped.movementPattern).toBe("anti_extension");
      expect(mapped.exerciseType).toBe("compound_strength");
      expect(mapped.impactLevel).toBeNull();
      expect(mapped.progressionFamily).toBeNull();
      expect(mapped.sourceMeta).toMatchObject({ category: "strength", mechanic: "compound", equipment: "ab_wheel" });
    });

    it("derives movement pattern only for unambiguous categories", () => {
      const cardio = mapRepdbExercise({ ...FIXTURE_ENTRY, id: "row-500", category: "cardio" });
      expect(cardio.movementPattern).toBe("cardio");
      const mobility = mapRepdbExercise({ ...FIXTURE_ENTRY, id: "hip-flow", category: "mobility" });
      expect(mobility.movementPattern).toBe("mobility");
    });

    it("degrades unknown enum values to null instead of guessing", () => {
      const mapped = mapRepdbExercise({
        ...FIXTURE_ENTRY,
        id: "mystery-move",
        category: "dancefighting",
        force_type: "sideways",
        mechanic: "isotonic",
        difficulty: "legendary",
      });
      expect(mapped.category).toBe("other");
      expect(mapped.forceType).toBeNull();
      expect(mapped.mechanic).toBeNull();
      expect(mapped.difficulty).toBeNull();
    });

    it("rejects entries without an id or name (strict required fields)", () => {
      expect(() => mapRawRepdbEntry({ ...FIXTURE_ENTRY, id: undefined })).toThrow(/id/i);
      expect(() => mapRawRepdbEntry({ ...FIXTURE_ENTRY, name_en: "" })).toThrow();
    });

    it("validates the envelope and its count", () => {
      const envelope = parseRepdbEnvelope(FIXTURE_ENVELOPE);
      expect(envelope.schema_version).toBe(3);
      expect(envelope.exercises).toHaveLength(1);
      expect(() =>
        parseRepdbEnvelope({ ...FIXTURE_ENVELOPE, exercises: "not-an-array" }),
      ).toThrow();
    });
  });

  describe("importRepdbCatalogue (validate → transform → persist)", () => {
    let db: FormeDatabase;
    let repos: FormeRepositories;

    beforeEach(() => {
      db = createFormeDatabase(`forme-repdb-${++counter}`);
      repos = createFormeRepositories(db);
    });

    afterEach(() => {
      db.close();
    });

    it("imports a raw envelope and records catalogue provenance", async () => {
      const result = await importRepdbCatalogue(FIXTURE_ENVELOPE, repos);
      expect(result.created).toBe(1);
      expect(result.processedCount).toBe(1);
      expect(result.schemaVersion).toBe(3);
      const meta = await repos.settings.getExerciseCatalogueMeta();
      expect(meta?.source).toBe("repdb");
      expect(meta?.schemaVersion).toBe(3);
      expect(meta?.exerciseCount).toBe(1);
    });

    it("is idempotent on refresh (upsert, not duplication)", async () => {
      await importRepdbCatalogue(FIXTURE_ENVELOPE, repos);
      const second = await importRepdbCatalogue(FIXTURE_ENVELOPE, repos);
      expect(second.created).toBe(0);
      expect(second.updated).toBe(1);
      expect((await db.exercises.count()) === 1).toBe(true);
    });

    it("rejects a malformed envelope without writing anything", async () => {
      await expect(importRepdbCatalogue({ exercises: [{}] }, repos)).rejects.toThrow();
      expect(await db.exercises.count()).toBe(0);
      expect(await repos.settings.getExerciseCatalogueMeta()).toBeNull();
    });
  });
});
