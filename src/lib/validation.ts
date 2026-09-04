import { z } from "zod";

// Shared query-param schemas. Every route parses its searchParams through
// one of these (or a route-specific extension) — bad input always becomes
// a 400 with a clear message, never a silent fallback to a default that
// masks a typo.

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export const letterSchema = z
  .string()
  .regex(/^[A-Za-z#]$/, "letter must be a single A-Z character or '#'")
  .optional();

export const yearSchema = z.coerce.number().int().min(2021).max(2100).optional();

// "International" isn't a literal value in matches.region — international
// events store region = NULL (confirmed during original data inspection).
// Each route translates "International" to `region IS NULL` in its SQL;
// see regionFilterSql below for the one shared implementation of that.
export const regionSchema = z.enum(["Americas", "Pacific", "EMEA", "China", "International"]).optional();

export const sortDirSchema = z.enum(["asc", "desc"]).default("desc");

/** Builds a Zod enum + a validated sortBy against an explicit allowlist. */
export function sortBySchema<T extends readonly [string, ...string[]]>(allowed: T) {
  return z.enum(allowed);
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

/** Parses a URLSearchParams object with a Zod schema, throwing a
 *  ValidationError (caught by each route into a 400 JSON response) on
 *  failure rather than letting a ZodError bubble up as a raw 500. */
export function parseParams<S extends z.ZodTypeAny>(schema: S, searchParams: URLSearchParams): z.infer<S> {
  const raw = Object.fromEntries(searchParams.entries());
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new ValidationError(result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  return result.data;
}
