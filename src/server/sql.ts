import { Prisma } from "@/generated/prisma/client";

// Reusable WHERE/HAVING fragments. All assume `matches` is aliased as `m`.
// Prisma.sql keeps every interpolated value a bound parameter, so these
// compose safely.

export function yearFilter(year: number | undefined): Prisma.Sql {
  return year ? Prisma.sql`AND EXTRACT(YEAR FROM m."utcTimestamp") = ${year}` : Prisma.empty;
}

/** International events are stored as `region = NULL` in the source data. */
export function regionFilter(region: string | undefined): Prisma.Sql {
  if (region === undefined) return Prisma.empty;
  if (region === "International") return Prisma.sql`AND m.region IS NULL`;
  return Prisma.sql`AND m.region = ${region}`;
}

/** HAVING clause: only players/teams that played in the last 12 months. */
export function activeFilter(active: boolean): Prisma.Sql {
  return active ? Prisma.sql`AND MAX(m."utcTimestamp") >= CURRENT_DATE - INTERVAL '12 months'` : Prisma.empty;
}

export function sortDirection(ascending: boolean): Prisma.Sql {
  return Prisma.raw(ascending ? "ASC" : "DESC");
}

/** Joins each player_map row (`pm`) to its map (`mp`) and match (`m`). */
export const JOIN_MAP_AND_MATCH = Prisma.sql`
  JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
  JOIN matches m ON pm."matchId" = m.id
`;
