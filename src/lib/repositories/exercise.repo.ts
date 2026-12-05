import { createBaseRecord, generateId, nowIso, touchRecord } from "@/core/domain/record";
import { canonicalEquipmentId, equipmentDisplayName } from "@/core/domain/taxonomy";
import type {
  ExerciseCatalogueInput,
  ExerciseMediaRecord,
  ExerciseRecord,
} from "@/core/types/exercise";
import type { EquipmentRecord } from "@/core/types/misc";
import type { ExerciseCatalogueMeta } from "@/core/types/settings";
import { exerciseCatalogueInputSchema } from "@/core/validation/exercise";
import { exerciseCatalogueMetaInputSchema } from "@/core/validation/settings";
import { SETTINGS_KEYS } from "@/core/types/settings";
import type { FormeDatabase } from "@/lib/db/dexie";
import { DataError, notFound, toDataError } from "@/lib/db/errors";
import { catalogueTransaction } from "@/lib/db/transactions";
import { z } from "zod";

export interface CatalogueImportSummary {
  created: number;
  updated: number;
  deprecated: number;
  /** Media rows after reconciliation (preserved + created). */
  mediaRows: number;
  /** Media rows whose id and localCacheKey were preserved (asset unchanged). */
  mediaPreserved: number;
  /** ACTUAL number of deleted media records (source no longer supplies the asset). */
  mediaRemoved: number;
  /** Catalogue equipment rows created by this import. */
  equipmentCreated: number;
  /** Whether the provenance metadata row was written (same transaction). */
  provenanceWritten: boolean;
}

export interface ExerciseListOptions {
  category?: ExerciseRecord["category"];
  includeDeprecated?: boolean;
  limit?: number;
  offset?: number;
}

export interface CatalogueImportOptions {
  /**
   * Provenance metadata written in the SAME transaction as the catalogue data,
   * so records and their provenance can never diverge.
   */
  catalogueMeta?: ExerciseCatalogueMeta;
}

/**
 * ExerciseRepository — the application's interface to the exercise catalogue
 * (`exercises`, `exerciseMedia`, `exerciseRelations`, catalogue `equipment`).
 *
 * Invariants:
 * - Import is UPSERT-ONLY. Existing entries are updated in place (stable ids),
 *   entries missing from the incoming catalogue are flagged `isDeprecated` and
 *   NEVER deleted, so historical workout records always resolve their
 *   `exerciseId` references.
 * - Media reconciliation: rows are matched by (exerciseId, variant, remoteUrl).
 *   Unchanged assets keep their row id AND their `localCacheKey` (references to
 *   already-downloaded offline images survive refreshes); changed source
 *   metadata updates the row; obsolete references are removed only when the
 *   source no longer supplies the asset. The Cache Storage media cache is
 *   never touched here (orphaned entries are garbage-collected separately).
 * - The whole batch — exercises, media, equipment, provenance — is ONE
 *   transaction: partial imports are impossible.
 * - Only catalogue tables are touched. User data is out of scope here.
 */
export class ExerciseRepository {
  constructor(private readonly db: FormeDatabase) {}

  /**
   * Validate and persist a catalogue batch. The whole batch is one transaction:
   * exercises + media reconciliation + equipment rows + provenance metadata.
   */
  async importCatalogue(
    entries: ExerciseCatalogueInput[],
    options: CatalogueImportOptions = {},
  ): Promise<CatalogueImportSummary> {
    if (!Array.isArray(entries) || entries.length === 0) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Catalogue import requires a non-empty array of entries",
      });
    }

    const now = nowIso();
    const validated: ExerciseCatalogueInput[] = entries.map((entry, index) => {
      const result = exerciseCatalogueInputSchema.safeParse(entry);
      if (!result.success) {
        throw new DataError({
          code: "VALIDATION_FAILED",
          message: `Catalogue entry at index ${index} ("${entry.slug ?? "unknown"}") is invalid`,
          details: z.prettifyError(result.error),
        });
      }
      // Zod v4 marks nullable keys optional in the inferred output; normalise
      // them to the strict repository contract (explicit null, never undefined).
      const data = result.data;
      return {
        ...data,
        description: data.description ?? null,
        isUnilateral: data.isUnilateral ?? null,
        isBodyweight: data.isBodyweight ?? null,
        movementPattern: data.movementPattern ?? null,
        exerciseType: data.exerciseType ?? null,
        impactLevel: data.impactLevel ?? null,
        progressionFamily: data.progressionFamily ?? null,
        sourceMeta: data.sourceMeta ?? null,
      };
    });

    // Validate provenance BEFORE opening the transaction so a bad meta fails
    // fast; it is validated again inside the tx by the write itself.
    if (options.catalogueMeta !== undefined) {
      const metaCheck = exerciseCatalogueMetaInputSchema.safeParse(options.catalogueMeta);
      if (!metaCheck.success) {
        throw new DataError({
          code: "VALIDATION_FAILED",
          message: "Catalogue provenance metadata is invalid",
          details: z.prettifyError(metaCheck.error),
        });
      }
    }

    const seenSourceIds = new Set(validated.map((e) => e.sourceId));

    try {
      return await catalogueTransaction(this.db, async () => {
        let created = 0;
        let updated = 0;
        let deprecated = 0;
        let mediaRows = 0;
        let mediaPreserved = 0;
        let mediaRemoved = 0;
        let equipmentCreated = 0;

        // Collect equipment catalogue rows across the whole batch (upserted
        // below, inside the same transaction).
        const equipmentSlugs = new Set<string>();
        for (const entry of validated) {
          for (const slug of entry.equipmentSlugs) equipmentSlugs.add(slug);
        }

        for (const entry of validated) {
          const existing = await this.db.exercises
            .where("[source+sourceId]")
            .equals([entry.source, entry.sourceId])
            .first();

          let exerciseId: string;
          if (existing) {
            exerciseId = existing.id;
            const merged: ExerciseRecord = touchRecord({
              ...existing,
              name: entry.name,
              slug: entry.slug,
              description: entry.description,
              category: entry.category,
              forceType: entry.forceType,
              mechanic: entry.mechanic,
              difficulty: entry.difficulty,
              bodyPart: entry.bodyPart,
              primaryMuscles: entry.primaryMuscles,
              secondaryMuscles: entry.secondaryMuscles,
              equipmentSlugs: entry.equipmentSlugs,
              canonicalEquipmentIds: entry.equipmentSlugs.map(canonicalEquipmentId),
              goals: entry.goals,
              tags: entry.tags,
              instructions: entry.instructions,
              isUnilateral: entry.isUnilateral,
              isBodyweight: entry.isBodyweight,
              movementPattern: entry.movementPattern,
              exerciseType: entry.exerciseType,
              impactLevel: entry.impactLevel,
              progressionFamily: entry.progressionFamily,
              sourceMeta: entry.sourceMeta,
              sourceLicense: entry.sourceLicense,
              isDeprecated: false, // re-published entries come back from deprecated
            });
            await this.db.exercises.put(merged);
            updated += 1;
          } else {
            exerciseId = generateId();
            const record: ExerciseRecord = {
              ...createBaseRecord(now),
              id: exerciseId,
              name: entry.name,
              slug: entry.slug,
              description: entry.description,
              category: entry.category,
              forceType: entry.forceType,
              mechanic: entry.mechanic,
              difficulty: entry.difficulty,
              bodyPart: entry.bodyPart,
              primaryMuscles: entry.primaryMuscles,
              secondaryMuscles: entry.secondaryMuscles,
              equipmentSlugs: entry.equipmentSlugs,
              canonicalEquipmentIds: entry.equipmentSlugs.map(canonicalEquipmentId),
              goals: entry.goals,
              tags: entry.tags,
              instructions: entry.instructions,
              isUnilateral: entry.isUnilateral,
              isBodyweight: entry.isBodyweight,
              movementPattern: entry.movementPattern,
              exerciseType: entry.exerciseType,
              impactLevel: entry.impactLevel,
              progressionFamily: entry.progressionFamily,
              sourceMeta: entry.sourceMeta,
              source: entry.source,
              sourceId: entry.sourceId,
              sourceLicense: entry.sourceLicense,
              isDeprecated: false,
            };
            await this.db.exercises.add(record);
            created += 1;
          }

          await this.reconcileMedia(exerciseId, entry, {
            onPreserved: () => mediaPreserved += 1,
            onRemoved: (count) => {
              mediaRemoved += count;
            },
          });
          mediaRows += entry.media.length;
        }

        // Upsert catalogue equipment rows (stable deterministic ids `cat:<slug>`,
        // preserving createdAt on re-imports).
        for (const slug of equipmentSlugs) {
          const id = canonicalEquipmentId(slug);
          const existingRow = await this.db.equipment.get(id);
          if (existingRow) {
            await this.db.equipment.put(
              touchRecord({ ...existingRow, name: equipmentDisplayName(slug) }),
            );
          } else {
            const row: EquipmentRecord = {
              ...createBaseRecord(now),
              id,
              name: equipmentDisplayName(slug),
              slug,
              category: "other", // equipment category is FORME-side, not a source fact
              scope: "catalogue",
              profileId: null,
            };
            await this.db.equipment.add(row);
            equipmentCreated += 1;
          }
        }

        // Flag (never delete) catalogue entries that disappeared from the source.
        const sourceName = validated[0]?.source ?? "";
        const allCatalogue = await this.db.exercises
          .where("source")
          .equals(sourceName)
          .toArray();
        for (const row of allCatalogue) {
          if (row.sourceId && !seenSourceIds.has(row.sourceId) && !row.isDeprecated) {
            await this.db.exercises.put(touchRecord({ ...row, isDeprecated: true }));
            deprecated += 1;
          }
        }

        // Provenance in the SAME transaction (atomic with the catalogue data).
        let provenanceWritten = false;
        if (options.catalogueMeta !== undefined) {
          await this.db.appSettings.put({
            key: SETTINGS_KEYS.exerciseCatalogueMeta,
            value: options.catalogueMeta,
            updatedAt: nowIso(),
          });
          provenanceWritten = true;
        }

        return {
          created,
          updated,
          deprecated,
          mediaRows,
          mediaPreserved,
          mediaRemoved,
          equipmentCreated,
          provenanceWritten,
        };
      });
    } catch (error) {
      throw toDataError(error);
    }
  }

  /**
   * Reconcile one exercise's media rows.
   * Identity: exerciseId + variant + remoteUrl.
   * - unchanged asset → preserve row id, localCacheKey; refresh attribution/mime.
   * - new asset → new row with localCacheKey null.
   * - obsolete reference (source no longer supplies it) → row removed.
   *   The Cache Storage media cache is NEVER cleared here.
   */
  private async reconcileMedia(
    exerciseId: string,
    entry: ExerciseCatalogueInput,
    counters: {
    onPreserved: (count?: number) => void;
    onRemoved: (count: number) => void;
  },
  ): Promise<void> {
    const existingMedia = await this.db.exerciseMedia
      .where("exerciseId")
      .equals(exerciseId)
      .toArray();
    const existingByKey = new Map(
      existingMedia.map((m) => [`${m.variant}|${m.remoteUrl}`, m]),
    );

    const incomingKeys = new Set<string>();
    const rowsToWrite: ExerciseMediaRecord[] = [];
    for (const m of entry.media) {
      const key = `${m.variant}|${m.remoteUrl}`;
      incomingKeys.add(key);
      const existing = existingByKey.get(key);
      if (existing) {
        // Preserve id + localCacheKey (offline reference survives the refresh);
        // refresh the mutable source metadata.
        rowsToWrite.push({
          ...existing,
          kind: m.kind,
          mimeType: m.mimeType,
          attribution: m.attribution,
        });
        counters.onPreserved();
      } else {
        rowsToWrite.push({
          id: generateId(),
          exerciseId,
          kind: m.kind,
          variant: m.variant,
          remoteUrl: m.remoteUrl,
          localCacheKey: null,
          mimeType: m.mimeType,
          attribution: m.attribution,
        });
      }
    }

    const obsolete = existingMedia.filter((m) => !incomingKeys.has(`${m.variant}|${m.remoteUrl}`));
    if (obsolete.length > 0) {
      await this.db.exerciseMedia.bulkDelete(obsolete.map((m) => m.id));
      counters.onRemoved(obsolete.length); // report the ACTUAL record count
    }
    if (rowsToWrite.length > 0) {
      await this.db.exerciseMedia.bulkPut(rowsToWrite);
    }
  }

  async get(id: string): Promise<ExerciseRecord> {
    try {
      const record = await this.db.exercises.get(id);
      if (!record) throw notFound(`Exercise ${id} not found`);
      return record;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async find(id: string): Promise<ExerciseRecord | null> {
    try {
      const record = await this.db.exercises.get(id);
      return record ?? null;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async count(): Promise<number> {
    try {
      return await this.db.exercises.count();
    } catch (error) {
      throw toDataError(error);
    }
  }

  async list(options: ExerciseListOptions = {}): Promise<ExerciseRecord[]> {
    try {
      const rows: ExerciseRecord[] = options.category
        ? await this.db.exercises.where("category").equals(options.category).sortBy("name")
        : await this.db.exercises.orderBy("name").toArray();
      const filtered = options.includeDeprecated ? rows : rows.filter((r) => !r.isDeprecated);
      const offset = options.offset ?? 0;
      const limit = options.limit ?? filtered.length;
      return filtered.slice(offset, offset + limit);
    } catch (error) {
      throw toDataError(error);
    }
  }

  async findBySource(sourceId: string, source: string = "repdb"): Promise<ExerciseRecord | null> {
    try {
      const record = await this.db.exercises
        .where("[source+sourceId]")
        .equals([source, sourceId])
        .first();
      return record ?? null;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async searchByName(query: string, limit = 20): Promise<ExerciseRecord[]> {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    try {
      const rows = await this.db.exercises.orderBy("name").toArray();
      return rows.filter((r) => !r.isDeprecated && r.name.toLowerCase().includes(q)).slice(0, limit);
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Look up a catalogue exercise by its URL slug (unique per source). */
  async findBySlug(slug: string): Promise<ExerciseRecord | null> {
    try {
      const record = await this.db.exercises.where("slug").equals(slug).first();
      return record ?? null;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Total media rows across the catalogue (status display). */
  async countMedia(): Promise<number> {
    try {
      return await this.db.exerciseMedia.count();
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Number of catalogue entries flagged deprecated (status display). */
  async countDeprecated(): Promise<number> {
    try {
      // NOTE: IndexedDB silently skips BOOLEAN index keys (true/false are not
      // valid keys), so the `isDeprecated` index is always empty — count with
      // a full scan instead (~708 rows, trivial).
      return await this.db.exercises.filter((row) => row.isDeprecated).count();
    } catch (error) {
      throw toDataError(error);
    }
  }

  /**
   * Record that a media asset is now present in (or evicted from) the offline
   * media cache. Called by the lazy media-cache workflow (Phase 2), never by
   * the import — reconciliation preserves this field across refreshes.
   */
  async setMediaCacheKey(mediaId: string, cacheKey: string | null): Promise<void> {
    try {
      const row = await this.db.exerciseMedia.get(mediaId);
      if (!row) throw notFound(`Media row ${mediaId} not found`);
      await this.db.exerciseMedia.put({ ...row, localCacheKey: cacheKey });
    } catch (error) {
      throw toDataError(error);
    }
  }

  async listMedia(exerciseId: string): Promise<ExerciseMediaRecord[]> {
    try {
      return await this.db.exerciseMedia.where("exerciseId").equals(exerciseId).toArray();
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Catalogue equipment rows (scope `catalogue`) — canonical FORME equipment. */
  async listCatalogueEquipment(): Promise<EquipmentRecord[]> {
    try {
      const rows = await this.db.equipment.where("scope").equals("catalogue").toArray();
      return rows.sort((a, b) => a.slug.localeCompare(b.slug));
    } catch (error) {
      throw toDataError(error);
    }
  }
}

// Re-exported for tests that assert media identity semantics.
export { mediaIdentity } from "@/core/types/exercise";
