import { Prisma } from "@/generated/prisma/client";

/**
 * Translates a validated region query param into a SQL fragment for a
 * `matches m` alias. "International" isn't a literal column value —
 * international events store `region = NULL` in the source data — so it
 * maps to `region IS NULL` rather than an equality check. Shared by every
 * route with a region filter (/api/stats, /api/records/kills,
 * /api/records/maps) so this translation lives in exactly one place.
 */
export function regionFilterSql(region: string | undefined): Prisma.Sql {
  if (region === undefined) return Prisma.empty;
  if (region === "International") return Prisma.sql`AND m.region IS NULL`;
  return Prisma.sql`AND m.region = ${region}`;
}

export function yearFilterSql(year: number | undefined): Prisma.Sql {
  return year ? Prisma.sql`AND EXTRACT(YEAR FROM m."utcTimestamp") = ${year}` : Prisma.empty;
}
