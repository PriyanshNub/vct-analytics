import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { handleApiRoute } from "@/lib/api-response";
import { paginationSchema, letterSchema, parseParams } from "@/lib/validation";

const querySchema = paginationSchema.extend({ letter: letterSchema });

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

export async function GET(req: NextRequest) {
  return handleApiRoute(async () => {
    const { page, pageSize, letter } = parseParams(querySchema, req.nextUrl.searchParams);
    const offset = (page - 1) * pageSize;

    const letterFilter =
      letter === undefined
        ? Prisma.sql`TRUE`
        : letter === "#"
          ? Prisma.sql`t.name !~ '^[A-Za-z]'`
          : Prisma.sql`t.name ILIKE ${letter + "%"}`;

    // Match-level (series) win/loss record — a team's series result, not a
    // per-map result.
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
      ORDER BY t.name ASC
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

    return NextResponse.json({
      teams,
      pagination: { page, pageSize, total: Number(totalRow[0]?.count ?? 0) },
    });
  });
}
