import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { handleApiRoute } from "@/lib/api-response";
import { yearSchema, regionSchema, parseParams } from "@/lib/validation";
import { regionFilterSql, yearFilterSql } from "@/lib/sql-filters";

const querySchema = z.object({
  scope: z.enum(["map", "series"]).default("map"),
  sort: z.enum(["most", "fewest"]).default("most"),
  year: yearSchema,
  region: regionSchema,
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

type MapRecordRow = {
  playerId: number;
  handle: string;
  teamId: number | null;
  teamName: string | null;
  opponentTeamName: string | null;
  matchId: string;
  mapName: string | null;
  event: string | null;
  utcTimestamp: Date | null;
  kills: number;
  deaths: number | null;
};

type SeriesRecordRow = {
  playerId: number;
  handle: string;
  teamId: number | null;
  teamName: string | null;
  matchId: string;
  event: string | null;
  utcTimestamp: Date | null;
  kills: bigint;
  deaths: bigint | null;
};

export async function GET(req: NextRequest) {
  return handleApiRoute(async () => {
    const q = parseParams(querySchema, req.nextUrl.searchParams);
    const dir = q.sort === "most" ? Prisma.raw("DESC") : Prisma.raw("ASC");
    const yearFilter = yearFilterSql(q.year);
    const regionFilter = regionFilterSql(q.region);

    if (q.scope === "map") {
      const rows = await prisma.$queryRaw<MapRecordRow[]>`
        SELECT
          pm."playerId", p.handle, pm."teamId", t.name AS "teamName",
          opp.name AS "opponentTeamName",
          pm."matchId", mp."mapName", m.event, m."utcTimestamp",
          pm."killsAll" AS kills, pm."deathsAll" AS deaths
        FROM player_map pm
        JOIN players p ON pm."playerId" = p.id
        JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
        JOIN matches m ON pm."matchId" = m.id
        LEFT JOIN teams t ON pm."teamId" = t.id
        LEFT JOIN teams opp ON opp.id = (CASE WHEN pm."teamId" = m."team0Id" THEN m."team1Id" ELSE m."team0Id" END)
        WHERE pm."killsAll" IS NOT NULL ${yearFilter} ${regionFilter}
        ORDER BY pm."killsAll" ${dir}
        LIMIT ${q.limit}
      `;
      return NextResponse.json({
        scope: q.scope,
        sort: q.sort,
        records: rows.map((r) => ({
          player: { id: r.playerId, handle: r.handle },
          team: r.teamId ? { id: r.teamId, name: r.teamName } : null,
          opponent: r.opponentTeamName,
          matchId: r.matchId,
          mapName: r.mapName,
          event: r.event,
          date: r.utcTimestamp,
          kills: r.kills,
          deaths: r.deaths,
        })),
      });
    }

    const rows = await prisma.$queryRaw<SeriesRecordRow[]>`
      SELECT
        pm."playerId", p.handle, pm."teamId", t.name AS "teamName",
        pm."matchId", m.event, m."utcTimestamp",
        SUM(pm."killsAll")::bigint AS kills,
        SUM(pm."deathsAll")::bigint AS deaths
      FROM player_map pm
      JOIN players p ON pm."playerId" = p.id
      JOIN matches m ON pm."matchId" = m.id
      LEFT JOIN teams t ON pm."teamId" = t.id
      WHERE pm."killsAll" IS NOT NULL ${yearFilter} ${regionFilter}
      GROUP BY pm."playerId", p.handle, pm."teamId", t.name, pm."matchId", m.event, m."utcTimestamp"
      ORDER BY kills ${dir}
      LIMIT ${q.limit}
    `;
    return NextResponse.json({
      scope: q.scope,
      sort: q.sort,
      records: rows.map((r) => ({
        player: { id: r.playerId, handle: r.handle },
        team: r.teamId ? { id: r.teamId, name: r.teamName } : null,
        matchId: r.matchId,
        event: r.event,
        date: r.utcTimestamp,
        kills: Number(r.kills),
        deaths: r.deaths !== null ? Number(r.deaths) : null,
      })),
    });
  });
}
