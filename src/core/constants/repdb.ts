/**
 * RepDB source configuration and REQUIRED attribution.
 *
 * Source of truth (verified 2026-11-25):
 * - Dataset JSON: https://exercise-dataset.com/exercises.json (schema_version 3, 708 exercises)
 * - Repository:   https://github.com/RepDB/exercise-dataset
 * - License:      RepDB Free Tier License v1.0 (LICENSE-DATA.md in the repository)
 *
 * License terms that FORME MUST honour:
 * 1. Free for personal and commercial use inside applications.
 * 2. ATTRIBUTION REQUIRED: a visible link — "Exercise data by RepDB (repdb.co)" —
 *    in the app's about/credits screen, the project README, or the website footer.
 *    FORME keeps it in README.md AND in the in-app credits (Settings → Data & credits,
 *    and the exercise library once the catalogue is imported).
 * 3. No redistribution as a dataset / API. FORME stores the catalogue locally for
 *    in-app use only and must never republish it.
 * 5. The images may NOT be used as input/reference/conditioning material for
 *    generative models. This restriction is recorded here and in DEVELOPMENT_GUIDELINES.md.
 */

export const REPODB_SOURCE = {
  id: "repdb",
  displayName: "RepDB",
  /** Public catalogue JSON (free tier). */
  catalogueUrl: "https://exercise-dataset.com/exercises.json",
  repositoryUrl: "https://github.com/RepDB/exercise-dataset",
  datasetHomepage: "https://exercise-dataset.com",
  /** Base for resolving relative image paths like `images/flat/<id>-start.webp`. */
  imagesBaseUrl: "https://raw.githubusercontent.com/RepDB/exercise-dataset/main/",
  license: {
    name: "RepDB Free Tier License (v1.0)",
    url: "https://github.com/RepDB/exercise-dataset/blob/main/LICENSE-DATA.md",
    attributionRequired: true,
    redistributionAllowed: false,
    generativeAiDerivationAllowed: false,
  },
} as const;

/** Required attribution line — keep verbatim wherever RepDB data is displayed. */
export const REPODB_ATTRIBUTION_LABEL = "Exercise data by RepDB (repdb.co)" as const;
export const REPODB_ATTRIBUTION_URL = "https://repdb.co" as const;

/** Attribution string persisted onto every imported exercise media row. */
export const REPODB_MEDIA_ATTRIBUTION =
  "Exercise image data by RepDB (repdb.co), RepDB Free Tier License" as const;
