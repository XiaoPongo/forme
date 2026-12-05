import type { ExerciseCatalogueMeta } from "@/core/types/settings";
import type {
  ExerciseMediaRecord,
  ExerciseRecord,
} from "@/core/types/exercise";
import type { EquipmentRecord } from "@/core/types/misc";
import type { FormeRepositories } from "@/lib/repositories";
import { importRepdbCatalogue } from "./adapter/repdb/import-exercises";
import {
  createRepdbHttpAdapter,
  type ExerciseSourceAdapter,
} from "./adapter/repdb/repdb.source";
import type { CatalogueImportResult } from "./adapter/repdb/import-exercises";

/**
 * Exercise library service (Phase 2) — the read side of the catalogue.
 *
 * The import workflow (fetch → validate → import → status) and the library
 * queries the UI needs live here so pages stay thin and every path is
 * unit-testable without a browser.
 *
 * Filtering strategy: a catalogue is small (~708 rows), so the library loads
 * ALL non-deprecated exercises once (sorted by name) and the UI filters
 * in-memory. That keeps every interaction offline-instant with no index
 * gymnastics, and the dataset size makes the memory cost trivial.
 */

export interface CatalogueStatus {
  /** True when provenance metadata exists AND at least one exercise is stored. */
  imported: boolean;
  meta: ExerciseCatalogueMeta | null;
  exerciseCount: number;
  mediaCount: number;
  deprecatedCount: number;
}

export async function getCatalogueStatus(
  repos: Pick<FormeRepositories, "exercises" | "settings">,
): Promise<CatalogueStatus> {
  const [meta, exerciseCount, mediaCount, deprecatedCount] = await Promise.all([
    repos.settings.getExerciseCatalogueMeta(),
    repos.exercises.count(),
    repos.exercises.countMedia(),
    repos.exercises.countDeprecated(),
  ]);
  return {
    imported: meta !== null && exerciseCount > 0,
    meta,
    exerciseCount,
    mediaCount,
    deprecatedCount,
  };
}

export interface CatalogueImportRun {
  result: CatalogueImportResult;
  status: CatalogueStatus;
}

/**
 * The full Phase 2 import workflow: fetch the catalogue through the source
 * adapter, import it atomically, then return the fresh status. The adapter is
 * injectable for tests and alternative sources; the default is the RepDB HTTP
 * adapter (user-initiated, NEVER run at startup — offline users skip it).
 * `onStage` lets the UI narrate the two phases (download → import).
 */
export async function runCatalogueImport(
  repos: Pick<FormeRepositories, "exercises" | "settings">,
  adapter: ExerciseSourceAdapter = createRepdbHttpAdapter(),
  onStage?: (stage: "downloading" | "importing") => void,
): Promise<CatalogueImportRun> {
  onStage?.("downloading");
  const fetched = await adapter.fetchCatalogue();
  onStage?.("importing");
  const result = await importRepdbCatalogue(fetched.envelope, repos);
  const status = await getCatalogueStatus(repos);
  return { result, status };
}

export interface LibraryData {
  status: CatalogueStatus;
  /** All non-deprecated catalogue exercises, sorted by name. */
  exercises: ExerciseRecord[];
  /** Catalogue equipment rows (for filter labels and detail resolution). */
  equipment: EquipmentRecord[];
  /** First image URL per exercise id (thumbnails; empty when no media). */
  thumbnails: Map<string, string>;
  /** Media rows whose localCacheKey is set (offline availability). */
  offlineMediaIds: Set<string>;
}

export async function loadLibrary(
  repos: Pick<FormeRepositories, "exercises" | "settings">,
): Promise<LibraryData> {
  const [status, exercises, equipment] = await Promise.all([
    getCatalogueStatus(repos),
    repos.exercises.list(),
    repos.exercises.listCatalogueEquipment(),
  ]);

  const thumbnails = new Map<string, string>();
  const offlineMediaIds = new Set<string>();
  for (const ex of exercises) {
    const media = await repos.exercises.listMedia(ex.id);
    const first = media.find((m) => m.kind === "image");
    if (first) thumbnails.set(ex.id, first.remoteUrl);
    for (const m of media) {
      if (m.localCacheKey !== null) offlineMediaIds.add(`${ex.id}:${m.id}`);
    }
  }

  return { status, exercises, equipment, thumbnails, offlineMediaIds };
}

const VARIANT_ORDER = ["main", "start", "peak"];

/** Deterministic, presentation-friendly media order (main/start/peak first). */
function sortMedia(media: ExerciseMediaRecord[]): ExerciseMediaRecord[] {
  return [...media].sort((a, b) => {
    const ia = VARIANT_ORDER.indexOf(a.variant);
    const ib = VARIANT_ORDER.indexOf(b.variant);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.variant.localeCompare(b.variant);
  });
}

export interface ExerciseDetail {
  exercise: ExerciseRecord;
  /** Images for this exercise (sorted main/start/peak). */
  media: ExerciseMediaRecord[];
  /** The catalogue equipment rows this exercise uses (resolved names). */
  equipment: EquipmentRecord[];
}

/** Resolve one exercise for the detail view (null → unknown slug → 404 UI). */
export async function getExerciseDetail(
  repos: Pick<FormeRepositories, "exercises">,
  slug: string,
): Promise<ExerciseDetail | null> {
  const exercise = await repos.exercises.findBySlug(slug);
  if (!exercise) return null;
  const [media, allEquipment] = await Promise.all([
    repos.exercises.listMedia(exercise.id),
    repos.exercises.listCatalogueEquipment(),
  ]);
  const used = new Set(exercise.canonicalEquipmentIds);
  return {
    exercise,
    media: sortMedia(media),
    equipment: allEquipment.filter((row) => used.has(row.id)),
  };
}
