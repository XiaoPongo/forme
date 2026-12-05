import type { ExerciseCatalogueInput } from "@/core/types/exercise";
import type { ExerciseCatalogueMeta } from "@/core/types/settings";
import { mapRawRepdbEntry } from "./repdb.mapper";
import { parseRepdbEnvelope } from "./repdb.schema";

/**
 * Catalogue import service — the boundary between "raw JSON" and "validated,
 * mapped, persisted catalogue".
 *
 * Phase 1 accepts ALREADY-FETCHED raw JSON (so tests and the future import CLI
 * can run without network). The fetch step lives in the HTTP adapter
 * (`repdb.source.ts`) and is invoked only by the explicit Phase 2 import
 * workflow — never at application startup.
 */

export interface CatalogueImportResult {
  created: number;
  updated: number;
  deprecated: number;
  mediaRows: number;
  /** Media rows whose id and localCacheKey were preserved (asset unchanged). */
  mediaPreserved: number;
  /** ACTUAL number of deleted media records (source no longer supplies the asset). */
  mediaRemoved: number;
  /** Catalogue equipment rows created by this import. */
  equipmentCreated: number;
  /** Whether the provenance metadata row was written (same transaction). */
  provenanceWritten: boolean;
  /** `count` advertised by the envelope vs entries actually processed. */
  envelopeCount: number;
  processedCount: number;
  schemaVersion: number;
  importedAt: string;
}

export async function importRepdbCatalogue(
  rawJson: unknown,
  repos: {
    exercises: {
      importCatalogue(
        entries: ExerciseCatalogueInput[],
        options?: { catalogueMeta?: ExerciseCatalogueMeta },
      ): Promise<{
        created: number;
        updated: number;
        deprecated: number;
        mediaRows: number;
        mediaPreserved: number;
        mediaRemoved: number;
        equipmentCreated: number;
        provenanceWritten: boolean;
      }>;
    };
  },
): Promise<CatalogueImportResult> {
  // 1. Validate the wire envelope.
  const envelope = parseRepdbEnvelope(rawJson);

  // 2. Transform every entry (strict parse + tolerant mapping).
  const inputs = envelope.exercises.map((entry) => mapRawRepdbEntry(entry));

  // 3. Persist via the repository — exercises, media, equipment AND the
  // provenance metadata are written in ONE transaction (atomic: either
  // everything lands or everything rolls back).
  const importedAt = new Date().toISOString();
  const summary = await repos.exercises.importCatalogue(inputs, {
    catalogueMeta: {
      source: "repdb",
      schemaVersion: envelope.schema_version,
      exerciseCount: inputs.length,
      importedAt,
    },
  });

  return {
    ...summary,
    envelopeCount: envelope.count,
    processedCount: inputs.length,
    schemaVersion: envelope.schema_version,
    importedAt,
  };
}
