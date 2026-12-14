import { z } from "zod";

// Every API route validates its query string with a Zod schema built from
// these pieces. Bad input becomes a 400 with a clear message, never a
// silent fallback to a default that would hide a typo.

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export const letterSchema = z
  .string()
  .regex(/^[A-Za-z#]$/, "letter must be a single A-Z character or '#'")
  .optional();

/** `?limit=` for "top N" endpoints. */
export const limitSchema = (defaultLimit: number) => z.coerce.number().int().min(1).max(200).default(defaultLimit);

export const yearSchema = z.coerce.number().int().min(2021).max(2100).optional();

/** "International" is not a stored value; see regionFilter in sql.ts. */
export const regionSchema = z.enum(["Americas", "Pacific", "EMEA", "China", "International"]).optional();

export function parseParams<S extends z.ZodTypeAny>(schema: S, searchParams: URLSearchParams): z.infer<S> {
  const result = schema.safeParse(Object.fromEntries(searchParams.entries()));
  if (!result.success) {
    throw new ValidationError(result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  return result.data;
}

/** Turns a `[id]` URL segment into a number, or null if it isn't an integer. */
export function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) ? id : null;
}
