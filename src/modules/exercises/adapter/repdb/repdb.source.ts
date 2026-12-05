import type { ISODateTime } from "@/core/types/common";
import type { RepdbDatasetEnvelope } from "@/core/types/repdb";
import { REPODB_SOURCE } from "@/core/constants/repdb";
import { parseRepdbEnvelope } from "./repdb.schema";

/**
 * Typed source-adapter interface.
 *
 * Phase 1 ships the interface, the config and a straightforward HTTP
 * implementation, but NOTHING calls it during application startup — the
 * catalogue import is an explicit future user action (Phase 2 workflow, see
 * modules/exercises/README.md). This keeps startup network-free and
 * offline-first.
 */

export interface ExerciseSourceFetchResult {
  sourceId: string;
  url: string;
  /** Dataset `schema_version` from the envelope. */
  schemaVersion: number;
  envelope: RepdbDatasetEnvelope;
  fetchedAt: ISODateTime;
  /** Response size in bytes (for the import log). */
  bytes: number;
}

export interface ExerciseSourceAdapter {
  readonly id: string;
  readonly displayName: string;
  readonly catalogueUrl: string;
  /** License metadata preserved with every import (attribution is REQUIRED). */
  readonly license: {
    name: string;
    url: string;
    attributionRequired: boolean;
  };
  /**
   * Retrieve the catalogue. Implementations must parse + validate the envelope
   * before returning; callers receive only a validated envelope.
   */
  fetchCatalogue(): Promise<ExerciseSourceFetchResult>;
}

/** Default HTTP adapter for the RepDB free-tier JSON (fetch injectable for tests). */
export function createRepdbHttpAdapter(
  options: { fetchImpl?: typeof fetch; url?: string } = {},
): ExerciseSourceAdapter {
  const fetchImpl = options.fetchImpl ?? fetch;
  const url = options.url ?? REPODB_SOURCE.catalogueUrl;

  return {
    id: REPODB_SOURCE.id,
    displayName: REPODB_SOURCE.displayName,
    catalogueUrl: url,
    license: {
      name: REPODB_SOURCE.license.name,
      url: REPODB_SOURCE.license.url,
      attributionRequired: REPODB_SOURCE.license.attributionRequired,
    },
    async fetchCatalogue(): Promise<ExerciseSourceFetchResult> {
      const response = await fetchImpl(url, { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`RepDB catalogue request failed: HTTP ${response.status} at ${url}`);
      }
      const bytes = Number(response.headers.get("content-length") ?? 0);
      const json: unknown = await response.json();
      const envelope = parseRepdbEnvelope(json);
      return {
        sourceId: REPODB_SOURCE.id,
        url,
        schemaVersion: envelope.schema_version,
        envelope,
        fetchedAt: new Date().toISOString(),
        bytes,
      };
    },
  };
}
