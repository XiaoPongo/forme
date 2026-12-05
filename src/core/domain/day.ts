
import type { LocalDate } from "@/core/types/common";

/**
 * Local-day helpers.
 *
 * FORME stores local day context on day-based records:
 * - `localDate` — the calendar day in the user's timezone (`YYYY-MM-DD`);
 * - `utcOffsetMinutes` — minutes EAST of UTC at capture time.
 */

/** Current UTC offset of the runtime timezone, in minutes east of UTC. */
export function utcOffsetMinutesNow(date: Date = new Date()): number {
  return -date.getTimezoneOffset();
}

/** The local calendar day for a given instant and offset. */
export function localDateFor(date: Date, utcOffsetMinutes: number): LocalDate {
  const shifted = new Date(date.getTime() + utcOffsetMinutes * 60_000);
  return shifted.toISOString().slice(0, 10) as LocalDate;
}

/** Convenience: local day context for "now". */
export function currentLocalDay(date: Date = new Date()): {
  localDate: LocalDate;
  utcOffsetMinutes: number;
} {
  const utcOffsetMinutes = utcOffsetMinutesNow(date);
  return { localDate: localDateFor(date, utcOffsetMinutes), utcOffsetMinutes };
}

/** Human label for an offset, e.g. `UTC+05:30` / `UTC-05:00`. */
export function formatUtcOffset(utcOffsetMinutes: number): string {
  const sign = utcOffsetMinutes < 0 ? "-" : "+";
  const abs = Math.abs(utcOffsetMinutes);
  const hours = String(Math.floor(abs / 60)).padStart(2, "0");
  const minutes = String(abs % 60).padStart(2, "0");
  return `UTC${sign}${hours}:${minutes}`;
}

/** Minutes between two ISO timestamps (sleep duration helper). */
export function sleepMinutes(startedAt: string, endedAt: string): number {
  const ms = new Date(endedAt).getTime() - new Date(startedAt).getTime();
  return Math.max(0, Math.round(ms / 60_000));
}
