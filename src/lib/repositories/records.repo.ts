import { createBaseRecord, nowIso } from "@/core/domain/record";
import type { CoachInsightRecord, PersonalRecordRecord } from "@/core/types/misc";
import {
  coachInsightInputSchema,
  personalRecordInputSchema,
  type CoachInsightInput,
  type PersonalRecordInput,
} from "@/core/validation/records";
import type { FormeDatabase } from "@/lib/db/dexie";
import { DataError, toDataError } from "@/lib/db/errors";
import { z } from "zod";

/**
 * RecordsRepository — personal records (PRs) and coach insights.
 *
 * PRs are written by the progression module after session completion — the UI
 * never hand-edits them. The "is this a PR?" decision lives in
 * modules/workout-engine/progression.ts (pure functions, unit-tested); this
 * repository is the persistence boundary.
 */
export class RecordsRepository {
  constructor(private readonly db: FormeDatabase) {}

  async addPersonalRecord(input: PersonalRecordInput): Promise<PersonalRecordRecord> {
    const parsed = personalRecordInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Personal record input is invalid",
        details: z.prettifyError(parsed.error),
      });
    }
    const record: PersonalRecordRecord = {
      ...createBaseRecord(nowIso()),
      ...parsed.data,
      workoutSessionId: parsed.data.workoutSessionId ?? null,
      note: parsed.data.note ?? null,
    };
    try {
      await this.db.personalRecords.add(record);
      return record;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async listPersonalRecords(profileId: string, exerciseId?: string): Promise<PersonalRecordRecord[]> {
    try {
      let rows: PersonalRecordRecord[];
      if (exerciseId) {
        rows = await this.db.personalRecords
          .where("[profileId+exerciseId]")
          .equals([profileId, exerciseId])
          .toArray();
      } else {
        rows = await this.db.personalRecords.where("profileId").equals(profileId).toArray();
      }
      rows.sort((a, b) => b.achievedAt.localeCompare(a.achievedAt));
      return rows;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** All PRs achieved within a session (for completion summaries). */
  async listForSession(profileId: string, sessionId: string): Promise<PersonalRecordRecord[]> {
    const rows = await this.listPersonalRecords(profileId);
    return rows.filter((r) => r.workoutSessionId === sessionId);
  }

  // --- Coach insights (deterministic rules persist their output here) ---

  async addInsight(input: CoachInsightInput): Promise<CoachInsightRecord> {
    const parsed = coachInsightInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Coach insight input is invalid",
        details: z.prettifyError(parsed.error),
      });
    }
    const record: CoachInsightRecord = {
      ...createBaseRecord(nowIso()),
      ...parsed.data,
      generatedAt: nowIso(),
      dismissedAt: null,
    };
    try {
      await this.db.coachInsights.add(record);
      return record;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async listInsights(profileId: string, limit = 10): Promise<CoachInsightRecord[]> {
    try {
      const rows = await this.db.coachInsights.where("profileId").equals(profileId).toArray();
      rows.sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
      return rows.slice(0, limit);
    } catch (error) {
      throw toDataError(error);
    }
  }

  async dismissInsight(profileId: string, insightId: string): Promise<void> {
    try {
      const row = await this.db.coachInsights.get(insightId);
      if (!row || row.profileId !== profileId) return;
      await this.db.coachInsights.put({ ...row, dismissedAt: nowIso(), updatedAt: nowIso() });
    } catch (error) {
      throw toDataError(error);
    }
  }
}
