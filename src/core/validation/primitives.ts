import { z } from "zod";

/**
 * Primitive validators shared by every boundary schema.
 * Zod v4 API.
 */

export const isoDateTimeSchema = z
  .string()
  .refine(
    (value) => !Number.isNaN(Date.parse(value)) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value),
    { message: "Must be an ISO 8601 date-time string" },
  );

export const localDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Must be a local calendar date (YYYY-MM-DD)" })
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number) as [number, number, number];
    if (month < 1 || month > 12 || day < 1) return false;
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return day <= daysInMonth;
  }, {
    message: "Must be a valid calendar date",
  });

/** Minutes east of UTC (IST = 330, CET = 60, EST = -300). */
export const utcOffsetMinutesSchema = z
  .number()
  .int()
  .min(-840)
  .max(840);

export const uuidSchema = z.uuid();

/** URL-safe slug: lowercase letters, digits and hyphens. */
export const slugSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: "Must be a lowercase slug (a-z, 0-9, hyphens)" });

/** Rating on a 1–5 integer scale (recovery/sleep subjectives). */
export const rating1to5Schema = z.number().int().min(1).max(5).nullable();

export const nonEmptyString = (max = 200) => z.string().trim().min(1).max(max);
export const optionalNullableString = (max = 500) =>
  z.string().trim().max(max).nullable().optional();
