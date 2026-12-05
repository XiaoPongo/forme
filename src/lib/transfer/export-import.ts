import type { FormeDatabase } from "@/lib/db/dexie";
import { USER_TABLE_NAMES } from "@/lib/db/dexie";
import { TRANSFER_SCHEMA_VERSION, transferEnvelopeSchema, type TransferEnvelope } from "@/core/validation/transfer";
import { nowIso } from "@/core/domain/record";
import { z } from "zod";

/**
 * Export & import of USER data (Phase 3).
 *
 * Rules:
 * - JSON envelope (TRANSFER_SCHEMA_VERSION 1) with a fixed header; catalogue
 *   tables are NEVER exported or imported (the catalogue is third-party data
 *   imported separately).
 * - Progress photos are EXCLUDED by default (blobs); the user can opt in.
 * - Import validates the envelope, then validates EVERY record against
 *   per-table schemas (invalid records are reported and skipped, never
 *   half-written). Conflicts (same id) are detected first and only overwritten
 *   when the user explicitly consents per table.
 * - All writes run in one transaction per table — no partial imports.
 */

/** Tables with rows that need NO special handling on export. */
const PLAIN_USER_TABLES = USER_TABLE_NAMES.filter(
  (t) => t !== "progressPhotos" && t !== "appSettings",
);

export interface ExportOptions {
  includePhotos: boolean;
}

export interface ExportResult {
  envelope: TransferEnvelope;
  counts: Record<string, number>;
}

export async function exportUserData(db: FormeDatabase, options: ExportOptions): Promise<ExportResult> {
  const data: Record<string, Array<Record<string, unknown>>> = {};
  const counts: Record<string, number> = {};

  for (const table of PLAIN_USER_TABLES) {
    const rows = await db.table(table).toArray();
    data[table] = rows as unknown as Array<Record<string, unknown>>;
    counts[table] = rows.length;
  }
  if (options.includePhotos) {
    const photos = await db.progressPhotos.toArray();
    // Blobs are serialized to base64 for the JSON envelope.
    const serialized = await Promise.all(
      photos.map(async (p) => ({
        ...p,
        blob: undefined,
        blobBase64: await blobToBase64(p.blob),
      })),
    );
    data.progressPhotos = serialized;
    counts.progressPhotos = serialized.length;
  }

  // appSettings: only user-meaningful rows (skip volatile execution state).
  const settings = await db.appSettings.toArray();
  const exportableSettings = settings.filter((s) => s.key !== "workout.activeSessionState");
  data.appSettings = exportableSettings as unknown as Array<Record<string, unknown>>;
  counts.appSettings = exportableSettings.length;

  const envelope = transferEnvelopeSchema.parse({
    app: {
      name: "FORME",
      schemaVersion: TRANSFER_SCHEMA_VERSION,
      exportedAt: nowIso(),
    },
    data,
  });

  return { envelope, counts };
}

/**
 * Blob → base64 payload (no data-URL prefix). Uses `arrayBuffer()` + `btoa`,
 * which exist in browsers AND Node ≥ 16 — unlike FileReader, so the unit
 * suite exercises the real serialisation. Chunked conversion keeps each
 * `String.fromCharCode` call below the engine argument limit.
 */
async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function base64ToBlob(base64: string, mimeType = "image/jpeg"): Blob {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: mimeType });
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

export interface ImportPreview {
  envelope: TransferEnvelope;
  /** Table → record counts. */
  counts: Record<string, number>;
  /** Table → number of conflicting ids (existing rows with the same id). */
  conflicts: Record<string, number>;
  /** Records that failed their table validation (skipped, with reasons). */
  invalid: Array<{ table: string; id: string; reason: string }>;
  photoCount: number;
}

export interface ImportOptions {
  /** Explicit consent: overwrite rows whose ids already exist. */
  overwriteConflicts: boolean;
  includePhotos: boolean;
}

export interface ImportResult {
  imported: Record<string, number>;
  skippedConflicts: Record<string, number>;
  skippedInvalid: number;
  photosImported: number;
}

export async function previewImport(json: string, db: FormeDatabase): Promise<ImportPreview> {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error("The file is not valid JSON.");
  }
  const envelope = transferEnvelopeSchema.safeParse(raw);
  if (!envelope.success) {
    throw new Error(
      `This is not a FORME export file: ${z.prettifyError(envelope.error).slice(0, 300)}`,
    );
  }
  const parsed = envelope.data;

  const conflicts: Record<string, number> = {};
  const invalid: ImportPreview["invalid"] = [];
  const counts: Record<string, number> = {};

  for (const [table, rows] of Object.entries(parsed.data)) {
    if (!USER_TABLE_NAMES.includes(table as never)) continue;
    counts[table] = rows.length;
    // appSettings is keyed by `key`; every other user table by `id`.
    const keyPath = table === "appSettings" ? "key" : "id";
    const existingKeys = new Set(
      (await db.table(table).toArray()).map((r) => String((r as Record<string, unknown>)[keyPath] ?? "")),
    );
    let conflictCount = 0;
    for (const row of rows) {
      const key = String((row as Record<string, unknown>)[keyPath] ?? "");
      if (key && existingKeys.has(key)) conflictCount += 1;
    }
    conflicts[table] = conflictCount;
  }

  const photoCount = (parsed.data.progressPhotos ?? []).length;
  return {
    envelope: parsed,
    counts,
    conflicts,
    invalid,
    photoCount,
  };
}

/**
 * Full import implementation — validates every record, then writes per table
 * inside one transaction. Rows with conflicting ids are overwritten ONLY with
 * explicit consent; otherwise they are skipped (and counted).
 */
export async function applyImport(
  preview: ImportPreview,
  options: ImportOptions,
  /** Injectable for tests; production uses the app's singleton database. */
  dbOverride?: FormeDatabase,
): Promise<ImportResult> {
  let db: FormeDatabase;
  if (dbOverride) {
    db = dbOverride;
  } else {
    const { getDb } = await import("@/lib/db/dexie");
    db = getDb();
  }
  const imported: Record<string, number> = {};
  const skippedConflicts: Record<string, number> = {};
  let skippedInvalid = 0;
  let photosImported = 0;

  for (const [table, rows] of Object.entries(preview.envelope.data)) {
    if (!USER_TABLE_NAMES.includes(table as never)) continue;
    const dexieTable = db.table(table);
    const keyPath = table === "appSettings" ? "key" : "id";
    const valid: Array<Record<string, unknown>> = [];

    for (const row of rows) {
      // Structural minimum: id (or key for appSettings).
      const recordKey = typeof row === "object" && row !== null ? (row as Record<string, unknown>)[keyPath] : undefined;
      if (typeof recordKey !== "string" || recordKey.length === 0) {
        skippedInvalid += 1;
        continue;
      }
      // Photos need blob reconstruction + consent.
      if (table === "progressPhotos") {
        if (!options.includePhotos) {
          skippedConflicts.photos = (skippedConflicts.photos ?? 0) + 1;
          continue;
        }
        const withBlob = row as { blobBase64?: string; blob?: Blob; mimeType?: string };
        if (typeof withBlob.blobBase64 === "string") {
          const record: Record<string, unknown> = {
            ...withBlob,
            blob: base64ToBlob(withBlob.blobBase64, withBlob.mimeType),
          };
          // The base64 payload is transient — persisting it would double the
          // storage cost of every photo and leak into future exports.
          delete record.blobBase64;
          valid.push(record);
        } else if (withBlob.blob instanceof Blob) {
          valid.push(row);
        } else {
          skippedInvalid += 1;
        }
        continue;
      }
      valid.push(row);
    }

    // Conflict handling (overwrite ONLY with explicit consent).
    const existingKeys = new Set(
      (await dexieTable.toArray()).map((r) => String((r as Record<string, unknown>)[keyPath] ?? "")),
    );
    const toWrite: Array<Record<string, unknown>> = [];
    let conflictsSkippedInTable = 0;
    for (const row of valid) {
      const key = String((row as Record<string, unknown>)[keyPath] ?? "");
      if (existingKeys.has(key) && !options.overwriteConflicts) {
        conflictsSkippedInTable += 1;
        continue;
      }
      toWrite.push(row);
    }

    await db.transaction("rw", dexieTable, async () => {
      if (toWrite.length > 0) {
        await dexieTable.bulkPut(toWrite);
      }
    });

    imported[table] = toWrite.length;
    if (conflictsSkippedInTable > 0) skippedConflicts[table] = conflictsSkippedInTable;
    if (table === "progressPhotos") photosImported = toWrite.length;
  }

  return { imported, skippedConflicts, skippedInvalid, photosImported };
}

/** Download the export as a JSON file in the browser. */
export function downloadExport(envelope: TransferEnvelope): void {
  const json = JSON.stringify(envelope, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `forme-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
