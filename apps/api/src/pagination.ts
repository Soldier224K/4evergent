import { clampOffset } from "@4evergent/database";

export interface ParsePaginationOptions {
  /** Maximum allowed page size; valid integers above this are clamped down. */
  max: number;
  /** Default page size when `limit` is omitted (defaults to 50). */
  defaultLimit?: number;
}

export type ParsePaginationResult =
  | { ok: true; limit: number; offset: number }
  | { ok: false; error: string };

function parseIntegerParam(
  searchParams: URLSearchParams,
  name: string,
): { present: false } | { present: true; ok: true; value: number } | { present: true; ok: false; error: string } {
  if (!searchParams.has(name)) return { present: false };
  const raw = searchParams.get(name);
  // Empty string, non-numeric, or fractional values are rejected.
  if (raw === null || raw.trim() === "") {
    return { present: true, ok: false, error: `${name} must be a valid integer` };
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
    return { present: true, ok: false, error: `${name} must be a valid integer` };
  }
  return { present: true, ok: true, value: parsed };
}

/**
 * Parse and validate `limit` and `offset` query parameters for list endpoints.
 * Rejects empty, non-numeric, or fractional values with a validation error,
 * and clamps valid integers to [1, max] for limit and [0, MAX_OFFSET] for offset.
 */
export function parsePaginationQuery(
  searchParams: URLSearchParams,
  options: ParsePaginationOptions,
): ParsePaginationResult {
  const defaultLimit = options.defaultLimit ?? 50;
  const parsedLimit = parseIntegerParam(searchParams, "limit");
  if (parsedLimit.present && !parsedLimit.ok) {
    return { ok: false, error: parsedLimit.error };
  }
  const parsedOffset = parseIntegerParam(searchParams, "offset");
  if (parsedOffset.present && !parsedOffset.ok) {
    return { ok: false, error: parsedOffset.error };
  }

  const limit = parsedLimit.present
    ? Math.max(1, Math.min(options.max, parsedLimit.value))
    : defaultLimit;
  const offset = parsedOffset.present ? clampOffset(parsedOffset.value) : 0;

  return { ok: true, limit, offset };
}
