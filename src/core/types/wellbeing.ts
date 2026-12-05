import type { BaseRecord, ISODateTime, LocalDayContext } from "./common";

/** Subjective recovery ratings (1–5 scale) captured once per local day. */
export interface RecoveryEntryRecord extends BaseRecord, LocalDayContext {
  profileId: string;
  soreness: number | null;
  fatigue: number | null;
  motivation: number | null;
  stress: number | null;
  note: string | null;
}

/** One night of sleep. `localDate` is the *night-of* date (morning after = next day). */
export interface SleepEntryRecord extends BaseRecord, LocalDayContext {
  profileId: string;
  startedAt: ISODateTime;
  endedAt: ISODateTime;
  /** Computed at write time from startedAt/endedAt; kept denormalised for queries. */
  durationMinutes: number;
  quality: number | null;
  note: string | null;
}

/** A single hydration log event; daily totals are aggregated in queries. */
export interface HydrationEntryRecord extends BaseRecord, LocalDayContext {
  profileId: string;
  amountMl: number;
  beverageType: string | null;
  loggedAt: ISODateTime;
}
