import { nowIso } from "@/core/domain/record";
import type { ISODateTime } from "@/core/types/common";
import {
  SETTINGS_KEYS,
  type AppSettingRecord,
  type ExerciseCatalogueMeta,
  type SettingsKey,
  type SettingsValueOf,
} from "@/core/types/settings";
import { APP_SETTINGS_SCHEMAS, schemaForSettingsKey } from "@/core/validation/settings";
import type { FormeDatabase } from "@/lib/db/dexie";
import { DataError, toDataError } from "@/lib/db/errors";
import { z } from "zod";

/**
 * SettingsRepository — validated key/value access to the `appSettings` table.
 * This is the application's interface to persisted app-level settings; nothing
 * else touches `appSettings` directly except the low-level helpers below,
 * which ProfileRepository reuses inside its own transactions.
 */

/** Read a raw setting value without schema knowledge (used inside transactions). */
export async function readSettingRaw(
  db: FormeDatabase,
  key: string,
): Promise<AppSettingRecord | null> {
  const row = await db.appSettings.get(key);
  return row ?? null;
}

/** Write a raw setting value inside an existing transaction scope. */
export async function writeSettingRaw(
  db: FormeDatabase,
  key: string,
  value: unknown,
): Promise<void> {
  await db.appSettings.put({ key, value, updatedAt: nowIso() });
}

/**
 * Read a setting and validate it against its registered schema — corrupt or
 * foreign values surface as VALIDATION_FAILED instead of being silently used.
 * Usable inside transaction scopes and by repositories that share the
 * appSettings table.
 */
export async function readSettingValidated<K extends SettingsKey>(
  db: FormeDatabase,
  key: K,
): Promise<SettingsValueOf<K>> {
  const row = await readSettingRaw(db, key);
  if (!row) return null as SettingsValueOf<K>;
  const schema = schemaForSettingsKey(key);
  if (!schema) {
    throw new DataError({
      code: "VALIDATION_FAILED",
      message: `No schema registered for settings key "${key}"`,
    });
  }
  const result = schema.safeParse(row.value);
  if (!result.success) {
    throw new DataError({
      code: "VALIDATION_FAILED",
      message: `Stored value for settings key "${key}" failed validation`,
      details: z.prettifyError(result.error),
    });
  }
  return result.data as SettingsValueOf<K>;
}

export class SettingsRepository {
  constructor(private readonly db: FormeDatabase) {}

  /** Read a setting; missing keys return `null`. Corrupt values raise VALIDATION_FAILED. */
  async get<K extends SettingsKey>(key: K): Promise<SettingsValueOf<K>> {
    try {
      const row = await this.db.appSettings.get(key);
      if (row === undefined) {
        return null as SettingsValueOf<K>;
      }
      const schema = schemaForSettingsKey(key);
      if (!schema) {
        throw new DataError({
          code: "VALIDATION_FAILED",
          message: `No schema registered for settings key "${key}"`,
        });
      }
      const result = schema.safeParse(row.value);
      if (!result.success) {
        throw new DataError({
          code: "VALIDATION_FAILED",
          message: `Stored value for settings key "${key}" failed validation`,
          details: z.prettifyError(result.error),
        });
      }
      return result.data as SettingsValueOf<K>;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Validate and persist a setting value. */
  async set<K extends SettingsKey>(key: K, value: SettingsValueOf<K>): Promise<void> {
    try {
      const schema = APP_SETTINGS_SCHEMAS[key];
      const result = schema.safeParse(value);
      if (!result.success) {
        throw new DataError({
          code: "VALIDATION_FAILED",
          message: `Value for settings key "${key}" is invalid`,
          details: z.prettifyError(result.error),
        });
      }
      await this.db.appSettings.put({ key, value: result.data, updatedAt: nowIso() });
    } catch (error) {
      throw toDataError(error);
    }
  }

  async getCurrentProfileId(): Promise<string | null> {
    return this.get(SETTINGS_KEYS.currentProfileId);
  }

  async setCurrentProfileId(profileId: string | null): Promise<void> {
    return this.set(SETTINGS_KEYS.currentProfileId, profileId);
  }

  async getOnboardingCompletedAt(): Promise<ISODateTime | null> {
    return this.get(SETTINGS_KEYS.onboardingCompletedAt);
  }

  async setOnboardingCompletedAt(at: ISODateTime | null): Promise<void> {
    return this.set(SETTINGS_KEYS.onboardingCompletedAt, at);
  }

  async getExerciseCatalogueMeta(): Promise<ExerciseCatalogueMeta | null> {
    return this.get(SETTINGS_KEYS.exerciseCatalogueMeta);
  }

  async setExerciseCatalogueMeta(meta: ExerciseCatalogueMeta): Promise<void> {
    return this.set(SETTINGS_KEYS.exerciseCatalogueMeta, meta);
  }

  /** All settings rows (settings screen introspection). */
  async listAll(): Promise<AppSettingRecord[]> {
    try {
      return await this.db.appSettings.toArray();
    } catch (error) {
      throw toDataError(error);
    }
  }
}
