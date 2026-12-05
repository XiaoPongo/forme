/**
 * Shared primitive shapes used by every FORME record.
 *
 * Conventions (see DATA_MODEL.md):
 * - `id` is a UUID string for user-generated records; catalogue records may use
 *   source-defined ids.
 * - Timestamps are stored as ISO 8601 UTC strings (e.g. `2026-11-25T18:32:10.000Z`).
 * - Records that represent a user's *day* (weight, sleep, sessions…) carry both
 *   `localDate` (`YYYY-MM-DD` in the user's timezone) and `utcOffsetMinutes`
 *   (positive east of UTC, e.g. IST = +330) so the local context is preserved
 *   even if the device timezone changes later.
 */

/** ISO 8601 UTC timestamp string. */
export type ISODateTime = string;

/** Calendar date string in the user's local timezone (`YYYY-MM-DD`). */
export type LocalDate = string;

/** Base shape for persisted records. */
export interface BaseRecord {
  id: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/** Local context attached to day-based records. */
export interface LocalDayContext {
  localDate: LocalDate;
  /** Minutes east of UTC at the time of capture (IST = 330, CET = 60, EST = -300). */
  utcOffsetMinutes: number;
}

export type UnitSystem = "metric" | "imperial";
