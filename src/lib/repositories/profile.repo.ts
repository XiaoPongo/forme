import { createBaseRecord, nowIso, touchRecord } from "@/core/domain/record";
import type { ISODateTime } from "@/core/types/common";
import { SETTINGS_KEYS } from "@/core/types/settings";
import type { EnsureProfileResult, ProfileRecord } from "@/core/types/profile";
import { profileInputSchema, profileUpdateSchema, type ProfileInput, type ProfileUpdate } from "@/core/validation/profile";
import type { FormeDatabase } from "@/lib/db/dexie";
import { DataError, notFound, toDataError } from "@/lib/db/errors";
import { profileTransaction } from "@/lib/db/transactions";
import { readSettingValidated, writeSettingRaw } from "./settings.repo";
import { z } from "zod";

/**
 * ProfileRepository — the application's interface to `profiles`.
 * Creating the first profile also makes it the current one (single
 * transaction), which is what onboarding does.
 */
interface EnsureProfileInvalid {
  invalidInput: true;
  details: unknown;
}

export class ProfileRepository {
  constructor(private readonly db: FormeDatabase) {}

  async create(input: ProfileInput, options?: { makeCurrent?: boolean; now?: ISODateTime }): Promise<ProfileRecord> {
    const now = options?.now ?? nowIso();
    const makeCurrent = options?.makeCurrent ?? true;
    const parsed = profileInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Profile input is invalid",
        details: z.prettifyError(parsed.error),
      });
    }
    const record: ProfileRecord = {
      ...createBaseRecord(now),
      ...parsed.data,
    };
    try {
      await profileTransaction(this.db, async () => {
        await this.db.profiles.add(record);
        if (makeCurrent) {
          await writeSettingRaw(this.db, SETTINGS_KEYS.currentProfileId, record.id);
        }
      });
      return record;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Fetch a profile or throw NOT_FOUND. */
  async get(id: string): Promise<ProfileRecord> {
    try {
      const record = await this.db.profiles.get(id);
      if (!record) throw notFound(`Profile ${id} not found`);
      return record;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Fetch a profile or return null. */
  async find(id: string): Promise<ProfileRecord | null> {
    try {
      const record = await this.db.profiles.get(id);
      return record ?? null;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async list(): Promise<ProfileRecord[]> {
    try {
      const rows = await this.db.profiles.toArray();
      return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } catch (error) {
      throw toDataError(error);
    }
  }

  async count(): Promise<number> {
    try {
      return await this.db.profiles.count();
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Validate and apply a partial update; bumps `updatedAt`. */
  async update(id: string, patch: ProfileUpdate): Promise<ProfileRecord> {
    const parsed = profileUpdateSchema.safeParse(patch);
    if (!parsed.success) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Profile update is invalid",
        details: z.prettifyError(parsed.error),
      });
    }
    try {
      const existing = await this.db.profiles.get(id);
      if (!existing) throw notFound(`Profile ${id} not found`);
      const updated = touchRecord({ ...existing, ...parsed.data });
      await this.db.profiles.put(updated);
      return updated;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** The profile the app currently operates on (null before onboarding). */
  async getCurrent(): Promise<ProfileRecord | null> {
    try {
      const id = await this.getCurrentId();
      if (!id) return null;
      return this.find(id);
    } catch (error) {
      throw toDataError(error);
    }
  }

  async getCurrentId(): Promise<string | null> {
    try {
      return await readSettingValidated(this.db, SETTINGS_KEYS.currentProfileId);
    } catch (error) {
      throw toDataError(error);
    }
  }

  /**
   * Complete onboarding for an EXISTING profile in one transaction:
   * sets the current-profile pointer and the completion timestamp together.
   * Never modifies the profile record itself — existing data cannot be
   * overwritten by this method.
   */
  async completeOnboarding(id: string, completedAt: ISODateTime): Promise<void> {
    try {
      await profileTransaction(this.db, async () => {
        const exists = await this.db.profiles.get(id);
        if (!exists) throw notFound(`Profile ${id} not found`);
        await this.db.appSettings.put({
          key: SETTINGS_KEYS.currentProfileId,
          value: id,
          updatedAt: nowIso(),
        });
        await this.db.appSettings.put({
          key: SETTINGS_KEYS.onboardingCompletedAt,
          value: completedAt,
          updatedAt: nowIso(),
        });
      });
    } catch (error) {
      throw toDataError(error);
    }
  }

  /**
   * Onboarding write path — CONCURRENCY-SAFE (Phase 1.1.1 pre-flight).
   * The profile existence check runs INSIDE the same readwrite transaction
   * that creates the profile, sets the current-profile pointer and stamps the
   * completion flag. IndexedDB serialises overlapping readwrite transactions,
   * so simultaneous onboarding attempts cannot create duplicate profiles: the
   * loser of the race sees the winner's pointer and adopts that profile,
   * never validating or overwriting from the (possibly stale) submitted input.
   */
  async ensureOnboardedProfile(
    input: ProfileInput,
    completedAt: ISODateTime,
    options?: { now?: ISODateTime },
  ): Promise<EnsureProfileResult> {
    const now = options?.now ?? nowIso();
    try {
      const result = await profileTransaction(
        this.db,
        async (): Promise<EnsureProfileResult | EnsureProfileInvalid> => {
        // 1. The current-profile pointer is the single source of truth.
        const pointer = await this.db.appSettings.get(SETTINGS_KEYS.currentProfileId);
        const pointerId = pointer && typeof pointer.value === "string" ? pointer.value : null;
        if (pointerId) {
          const existing = await this.db.profiles.get(pointerId);
          if (existing) {
            const completed = await this.db.appSettings.get(SETTINGS_KEYS.onboardingCompletedAt);
            if (!completed) {
              // Crash recovery, inside the same transaction: stamp the flag
              // without touching any profile data.
              await this.db.appSettings.put({
                key: SETTINGS_KEYS.onboardingCompletedAt,
                value: completedAt,
                updatedAt: nowIso(),
              });
              return { profile: existing, created: false, recovered: true };
            }
            return { profile: existing, created: false, recovered: false };
          }
          // Dangling pointer (cannot happen through these APIs — pointer and
          // row are written in one transaction) → treat as absent, create fresh.
        }

        // 2. Creation path — validate ONLY here; an existing profile must
        // never be re-validated against (possibly stale) form input.
        // NOTE: do NOT throw inside the transaction scope — Dexie re-wraps
        // tx-scope errors as DexieError, losing typed codes. Return a
        // sentinel instead; the DataError is thrown OUTSIDE the transaction.
        const parsed = profileInputSchema.safeParse(input);
        if (!parsed.success) {
          return { invalidInput: true, details: z.prettifyError(parsed.error) };
        }
        const record: ProfileRecord = {
          ...createBaseRecord(now),
          ...parsed.data,
        };
        await this.db.profiles.add(record);
        await this.db.appSettings.put({
          key: SETTINGS_KEYS.currentProfileId,
          value: record.id,
          updatedAt: nowIso(),
        });
        await this.db.appSettings.put({
          key: SETTINGS_KEYS.onboardingCompletedAt,
          value: completedAt,
          updatedAt: nowIso(),
        });
        return { profile: record, created: true, recovered: false };
        },
      );
      if ("invalidInput" in result) {
        throw new DataError({
          code: "VALIDATION_FAILED",
          message: "Profile input is invalid",
          details: result.details,
        });
      }
      return result;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /**
   * Onboarding write path: create the profile, make it current AND stamp the
   * completion timestamp in ONE transaction. Used by the onboarding service
   * so a crash between steps can never leave a half-onboarded state that a
   * retry would duplicate.
   */
  async createAndCompleteOnboarding(
    input: ProfileInput,
    completedAt: ISODateTime,
    options?: { now?: ISODateTime },
  ): Promise<ProfileRecord> {
    const now = options?.now ?? nowIso();
    const parsed = profileInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Profile input is invalid",
        details: z.prettifyError(parsed.error),
      });
    }
    const record: ProfileRecord = {
      ...createBaseRecord(now),
      ...parsed.data,
    };
    try {
      await profileTransaction(this.db, async () => {
        await this.db.profiles.add(record);
        await this.db.appSettings.put({
          key: SETTINGS_KEYS.currentProfileId,
          value: record.id,
          updatedAt: nowIso(),
        });
        await this.db.appSettings.put({
          key: SETTINGS_KEYS.onboardingCompletedAt,
          value: completedAt,
          updatedAt: nowIso(),
        });
      });
      return record;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Switch the current profile (must exist). */
  async setCurrent(id: string): Promise<void> {
    try {
      const exists = await this.db.profiles.get(id);
      if (!exists) throw notFound(`Profile ${id} not found`);
      await this.db.appSettings.put({
        key: SETTINGS_KEYS.currentProfileId,
        value: id,
        updatedAt: nowIso(),
      });
    } catch (error) {
      throw toDataError(error);
    }
  }
}
