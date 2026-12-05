/**
 * Typed errors for the data layer. Repositories convert low-level failures
 * (Dexie/IndexedDB errors, Zod failures, missing rows) into `DataError` so
 * callers never need to know about Dexie internals.
 */

export type DataErrorCode =
  | "NOT_FOUND"
  | "VALIDATION_FAILED"
  | "CONFLICT"
  | "STORAGE_UNAVAILABLE"
  | "UNKNOWN";

export interface DataErrorOptions {
  code: DataErrorCode;
  message: string;
  cause?: unknown;
  /** Field-level details, e.g. Zod issue list. */
  details?: unknown;
}

export class DataError extends Error {
  readonly code: DataErrorCode;
  readonly details?: unknown;

  constructor(options: DataErrorOptions) {
    super(options.message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "DataError";
    this.code = options.code;
    this.details = options.details;
  }
}

export function notFound(message: string): DataError {
  return new DataError({ code: "NOT_FOUND", message });
}

export function validationFailed(message: string, details?: unknown, cause?: unknown): DataError {
  return new DataError({ code: "VALIDATION_FAILED", message, details, cause });
}

export function storageUnavailable(message: string, cause?: unknown): DataError {
  return new DataError({ code: "STORAGE_UNAVAILABLE", message, cause });
}

/** Convert an unknown thrown value into a `DataError` (idempotent). */
export function toDataError(error: unknown): DataError {
  if (error instanceof DataError) return error;
  // Dexie re-throws errors thrown INSIDE a transaction scope as a new Error
  // object (same message, the original attached as `cause`). Unwrap one level
  // so typed codes (VALIDATION_FAILED, NOT_FOUND, …) survive transaction
  // boundaries instead of degrading to UNKNOWN.
  const cause = (error as { cause?: unknown } | null)?.cause;
  if (cause instanceof DataError) return cause;
  if (error instanceof Error) {
    const name = error.name;
    if (name === "NotFoundError" || name === "VersionError") {
      return new DataError({ code: "NOT_FOUND", message: error.message, cause: error });
    }
    if (
      name === "QuotaExceededError" ||
      name === "InvalidStateError" ||
      name === "OpenFailedError" ||
      name === "DatabaseClosedError"
    ) {
      return storageUnavailable(error.message, error);
    }
    return new DataError({ code: "UNKNOWN", message: error.message, cause: error });
  }
  return new DataError({ code: "UNKNOWN", message: String(error) });
}
