/**
 * Repository layer — the application's ONLY interface to persistence.
 *
 * Rules (DEVELOPMENT_GUIDELINES.md):
 * - UI components and stores call repositories, never Dexie tables directly.
 * - Repositories validate at the boundary (Zod) and throw `DataError`.
 * - Repositories do not import React and must work in Node tests.
 *
 * `createFormeRepositories(db)` builds a connected bundle so callers (and
 * tests) always share one database instance across repositories.
 */

import type { FormeDatabase } from "@/lib/db/dexie";
import { ExerciseRepository } from "./exercise.repo";
import { MeasurementRepository } from "./measurement.repo";
import { ProfileRepository } from "./profile.repo";
import { SettingsRepository } from "./settings.repo";
import { WorkoutRepository } from "./workout.repo";
import { TrainingProfileRepository } from "./training-profile.repo";
import { WellbeingRepository } from "./wellbeing.repo";
import { RecordsRepository } from "./records.repo";
import { CardioRepository } from "./cardio.repo";
import { ProgrammeRepository } from "./programme.repo";

export interface FormeRepositories {
  profiles: ProfileRepository;
  settings: SettingsRepository;
  exercises: ExerciseRepository;
  workouts: WorkoutRepository;
  measurements: MeasurementRepository;
  training: TrainingProfileRepository;
  wellbeing: WellbeingRepository;
  records: RecordsRepository;
  cardio: CardioRepository;
  programmes: ProgrammeRepository;
}

export function createFormeRepositories(db: FormeDatabase): FormeRepositories {
  return {
    profiles: new ProfileRepository(db),
    settings: new SettingsRepository(db),
    exercises: new ExerciseRepository(db),
    workouts: new WorkoutRepository(db),
    measurements: new MeasurementRepository(db),
    training: new TrainingProfileRepository(db),
    wellbeing: new WellbeingRepository(db),
    records: new RecordsRepository(db),
    cardio: new CardioRepository(db),
    programmes: new ProgrammeRepository(db),
  };
}

export { ExerciseRepository } from "./exercise.repo";
export { MeasurementRepository } from "./measurement.repo";
export { ProfileRepository } from "./profile.repo";
export { SettingsRepository } from "./settings.repo";
export { WorkoutRepository } from "./workout.repo";
export type { CatalogueImportSummary } from "./exercise.repo";
export type { SessionWithExercises } from "./workout.repo";
