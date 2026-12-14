import { prisma } from "@/server/db";
import { Prisma } from "@/generated/prisma/client";

type TeamAggRow = {
  id: number;
  name: string;
  country: string | null;
  wins: bigint;
  losses: bigint;
  lastPlayed: Date | null;
};

type TeamMapStatRow = {
  teamId: number;
  maps: bigint;
  kills: bigint;
  deaths: bigint;
  mapsWithRating: bigint;
  ratingSum: number | null;
};

export type TeamIndexRow = {
  id: number;
  name: string;
  country: string | null;
  wins: number;
  losses: number;
  maps: number;
  kills: number;
  deaths: number;
  kd: number;
  rating: { value: number | null; available: boolean };
  lastPlayed: Date | null;
};

/** Shared by GET /api/teams and the /teams page — same pattern as
 *  getPlayersIndex (see src/lib/queries/players.ts for why). */
export async function getTeamsIndex({
  letter,
  page = 1,
  pageSize = 50,
}: {
  letter?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ teams: TeamIndexRow[]; total: number }> {
  const offset = (page - 1) * pageSize;

  const letterFilter =
    letter === undefined
      ? Prisma.sql`TRUE`
      : letter === "#"
        ? Prisma.sql`t.name !~ '^[A-Za-z]'`
        : Prisma.sql`t.name ILIKE ${letter + "%"}`;

  const rows = await prisma.$queryRaw<TeamAggRow[]>`
    SELECT
      t.id, t.name, t.country,
      COUNT(*) FILTER (WHERE
        (m."team0Id" = t.id AND m."score0" > m."score1") OR
        (m."team1Id" = t.id AND m."score1" > m."score0")
      )::bigint AS wins,
      COUNT(*) FILTER (WHERE
        (m."team0Id" = t.id AND m."score0" < m."score1") OR
        (m."team1Id" = t.id AND m."score1" < m."score0")
      )::bigint AS losses,
      MAX(m."utcTimestamp") AS "lastPlayed"
    FROM teams t
    JOIN matches m ON m."team0Id" = t.id OR m."team1Id" = t.id
    WHERE ${letterFilter} AND m."score0" IS NOT NULL AND m."score1" IS NOT NULL
    GROUP BY t.id, t.name, t.country
    ORDER BY LOWER(t.name) ASC
    LIMIT ${pageSize} OFFSET ${offset}
  `;

  const totalRow = await prisma.$queryRaw<{ count: bigint }[]>`
    SELECT COUNT(DISTINCT t.id)::bigint AS count
    FROM teams t
    JOIN matches m ON m."team0Id" = t.id OR m."team1Id" = t.id
    WHERE ${letterFilter}
  `;

  const teamIds = rows.map((r) => r.id);
  const mapStatRows = teamIds.length
    ? await prisma.$queryRaw<TeamMapStatRow[]>`
        SELECT
          pm."teamId",
          COUNT(DISTINCT (pm."matchId", pm."gameId"))::bigint AS maps,
          COALESCE(SUM(pm."killsAll"), 0)::bigint AS kills,
          COALESCE(SUM(pm."deathsAll"), 0)::bigint AS deaths,
          COUNT(*) FILTER (WHERE mp."performanceAvailable")::bigint AS "mapsWithRating",
          SUM(pm."ratingAll") FILTER (WHERE mp."performanceAvailable") AS "ratingSum"
        FROM player_map pm
        JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
        WHERE pm."teamId" IN (${Prisma.join(teamIds)})
        GROUP BY pm."teamId"
      `
    : [];
  const statsByTeam = new Map(mapStatRows.map((r) => [r.teamId, r]));

  const teams = rows.map((r) => {
    const s = statsByTeam.get(r.id);
    const kills = Number(s?.kills ?? 0);
    const deaths = Number(s?.deaths ?? 0);
    const mapsWithRating = Number(s?.mapsWithRating ?? 0);
    const ratingAvailable = mapsWithRating > 0;
    return {
      id: r.id,
      name: r.name,
      country: r.country,
      wins: Number(r.wins),
      losses: Number(r.losses),
      maps: Number(s?.maps ?? 0),
      kills,
      deaths,
      kd: deaths > 0 ? kills / deaths : kills,
      rating: {
        value: ratingAvailable ? Number(s!.ratingSum) / mapsWithRating : null,
        available: ratingAvailable,
      },
      lastPlayed: r.lastPlayed,
    };
  });

  return { teams, total: Number(totalRow[0]?.count ?? 0) };
}
