import { createBaseRecord, nowIso } from "@/core/domain/record";
import type { CardioSessionRecord } from "@/core/types/training";
import { cardioSessionInputSchema, type CardioSessionInput } from "@/core/validation/training";
import type { FormeDatabase } from "@/lib/db/dexie";
import { DataError, notFound, toDataError } from "@/lib/db/errors";
import { z } from "zod";

/**
 * CardioRepository — standalone cardio sessions (Phase 3). Cardio is
 * first-class: manual logging only, no wearables, no GPS, no third-party APIs.
 * Pace/speed are DERIVED for display, never stored as authority.
 */
export class CardioRepository {
  constructor(private readonly db: FormeDatabase) {}

  async add(input: CardioSessionInput): Promise<CardioSessionRecord> {
    const parsed = cardioSessionInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Cardio session input is invalid",
        details: z.prettifyError(parsed.error),
      });
    }
    const record: CardioSessionRecord = {
      ...createBaseRecord(nowIso()),
      profileId: parsed.data.profileId,
      activity: parsed.data.activity,
      exerciseId: parsed.data.exerciseId ?? null,
      startedAt: parsed.data.startedAt,
      durationMinutes: parsed.data.durationMinutes,
      distanceMeters: parsed.data.distanceMeters ?? null,
      effort: parsed.data.effort ?? null,
      localDate: parsed.data.localDate,
      utcOffsetMinutes: parsed.data.utcOffsetMinutes,
      notes: parsed.data.notes ?? null,
    };
    try {
      await this.db.cardioSessions.add(record);
      return record;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async list(profileId: string, limit = 60): Promise<CardioSessionRecord[]> {
    try {
      const rows = await this.db.cardioSessions.where("profileId").equals(profileId).toArray();
      rows.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
      return rows.slice(0, limit);
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Derived pace in min/km (null without distance or when distance is 0). */
  paceMinPerKm(record: CardioSessionRecord): number | null {
    if (record.distanceMeters === null || record.distanceMeters <= 0) return null;
    return (record.durationMinutes / (record.distanceMeters / 1000));
  }

  async remove(profileId: string, sessionId: string): Promise<void> {
    try {
      const row = await this.db.cardioSessions.get(sessionId);
      if (!row || row.profileId !== profileId) {
        throw notFound(`Cardio session ${sessionId} not found`);
      }
      await this.db.cardioSessions.delete(sessionId);
    } catch (error) {
      throw toDataError(error);
    }
  }

  async totalDurationMinutes(profileId: string, localDates: string[]): Promise<number> {
    try {
      const rows = await this.db.cardioSessions.where("profileId").equals(profileId).toArray();
      return rows
        .filter((r) => localDates.includes(r.localDate))
        .reduce((sum, r) => sum + r.durationMinutes, 0);
    } catch (error) {
      throw toDataError(error);
    }
  }
}
