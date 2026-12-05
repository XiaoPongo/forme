/**
 * External response types for the RepDB free-tier exercise dataset.
 *
 * These mirror the ACTUAL published JSON (verified against
 * https://exercise-dataset.com/exercises.json, `schema_version: 3`, 708
 * exercises). They describe the wire format only — never persist these
 * directly; the adapter maps them to FORME's internal `ExerciseCatalogueInput`.
 */

export interface RepdbDatasetEnvelope {
  name: string;
  homepage: string;
  license: string;
  schema_version: number;
  count: number;
  note?: string;
  exercises: RepdbExercise[];
}

export interface RepdbExerciseImages {
  flat?: {
    start?: string;
    peak?: string;
  };
  /** Reserved for other image styles the dataset may add in future versions. */
  [style: string]: Record<string, string> | undefined;
}

export interface RepdbExercise {
  /** Slug id, e.g. `ab-wheel-rollout`. */
  id: string;
  name_en: string;
  name_de?: string;
  name_es?: string;
  description_en?: string;
  description_de?: string;
  description_es?: string;
  category: string;
  /** `push` | `pull` | `static` (static = holds/stretching). */
  force_type?: string;
  /** `compound` | `isolation`. */
  mechanic?: string;
  /** `beginner` | `intermediate` | `advanced`. */
  difficulty?: string;
  /** Optional equipment slug, e.g. `ab_wheel`. */
  equipment?: string;
  /** e.g. `core`, `upper_legs`. */
  body_part?: string;
  primary_muscles?: string[];
  secondary_muscles?: string[];
  goals?: string[];
  tags?: string[];
  is_unilateral?: boolean;
  is_bodyweight?: boolean;
  instructions_en?: string[];
  instructions_de?: string[];
  instructions_es?: string[];
  images?: RepdbExerciseImages;
}
