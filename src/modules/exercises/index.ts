import type { FormeModuleInfo } from "@/core/types/module";

export const MODULE_INFO: FormeModuleInfo = {
  id: "exercises",
  title: "Exercise catalogue",
  summary:
    "Imports, validates and stores the RepDB exercise catalogue locally; provides the browsable exercise library and offline media caching for the workout engine.",
  phase: 2,
  status: "active",
};

export { createRepdbHttpAdapter, type ExerciseSourceAdapter, type ExerciseSourceFetchResult } from "./adapter/repdb/repdb.source";
export { mapRawRepdbEntry, mapRepdbExercise } from "./adapter/repdb/repdb.mapper";
export { importRepdbCatalogue, type CatalogueImportResult } from "./adapter/repdb/import-exercises";
export { parseRepdbEnvelope, repdbDatasetEnvelopeSchema } from "./adapter/repdb/repdb.schema";
export {
  getCatalogueStatus,
  getExerciseDetail,
  loadLibrary,
  runCatalogueImport,
  type CatalogueImportRun,
  type CatalogueStatus,
  type ExerciseDetail,
  type LibraryData,
} from "./library-service";
