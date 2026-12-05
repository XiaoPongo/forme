import { z } from "zod";
import { isoDateTimeSchema } from "./primitives";

/**
 * Import/export boundary. A transfer file is an envelope with a fixed header
 * and per-table record arrays. Records inside `data` are validated against
 * their own table schemas at import time (two-stage validation) — the envelope
 * only guarantees structure, so unknown future tables can ride along safely.
 */

export const TRANSFER_SCHEMA_VERSION = 1 as const;

export const transferEnvelopeSchema = z.strictObject({
  app: z.strictObject({
    name: z.literal("FORME"),
    schemaVersion: z.number().int().positive(),
    exportedAt: isoDateTimeSchema,
  }),
  /** Table name → array of raw records for that table. */
  data: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

export type TransferEnvelope = z.infer<typeof transferEnvelopeSchema>;
export type TransferEnvelopeInput = z.input<typeof transferEnvelopeSchema>;
