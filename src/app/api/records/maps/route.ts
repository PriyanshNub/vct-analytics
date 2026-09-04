import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { handleApiRoute } from "@/lib/api-response";
import { yearSchema, regionSchema, parseParams } from "@/lib/validation";
import { regionFilterSql, yearFilterSql } from "@/lib/sql-filters";

const querySchema = z.object({
  type: z.enum(["longest_map", "longest_series", "dominance"]).default("longest_map"),
  sort: z.enum(["most", "fewest"]).default("most"),
  year: yearSchema,
  region: regionSchema,
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

// Valorant overtime is win-by-2 starting once both teams reach 12: a plain
// 13-12 regulation finish is structurally impossible (the match would
// already have ended before round 24 if either side reached 13 first), so
// any map beyond 24 rounds is genuine overtime, added in pairs (25-26,
// 27-28, ...). Cross-checked against the reference site's own displayed
// numbers (not just its prose, which loosely says "25") — e.g. a 48-round
// map shows "+24" OT there, i.e. rounds - 24, confirmed across every
// visible example.
const REGULATION_ROUNDS = 24;

type LongestMapRow = {
  matchId: string;
  gameId: string;
  mapName: string | null;
  duration: string | null;
  rounds: number;
  event: string | null;
  utcTimestamp: Date | null;
  team0Name: string | null;
  team0Country: string | null;
  team1Name: string | null;
  team1Country: string | null;
  score0: number | null;
  score1: number | null;
};

type LongestSeriesRow = {
  matchId: string;
  event: string | null;
  utcTimestamp: Date | null;
  team0Name: string | null;
  team0Country: string | null;
  team1Name: string | null;
  team1Country: string | null;
  totalRounds: bigint;
  mapCount: bigint;
};

export async function GET(req: NextRequest) {
  return handleApiRoute(async () => {
    const q = parseParams(querySchema, req.nextUrl.searchParams);
    const yearFilter = yearFilterSql(q.year);
    const regionFilter = regionFilterSql(q.region);
    const dir = q.sort === "most" ? Prisma.raw("DESC") : Prisma.raw("ASC");

    if (q.type === "longest_series") {
      const rows = await prisma.$queryRaw<LongestSeriesRow[]>`
        SELECT
          m.id AS "matchId", m.event, m."utcTimestamp",
          t0.name AS "team0Name", t0.country AS "team0Country",
          t1.name AS "team1Name", t1.country AS "team1Country",
          SUM(mp."score0" + mp."score1")::bigint AS "totalRounds",
          COUNT(*)::bigint AS "mapCount"
        FROM matches m
        JOIN maps mp ON mp."matchId" = m.id
        LEFT JOIN teams t0 ON t0.id = m."team0Id"
        LEFT JOIN teams t1 ON t1.id = m."team1Id"
        WHERE mp."score0" IS NOT NULL AND mp."score1" IS NOT NULL ${yearFilter} ${regionFilter}
        GROUP BY m.id, m.event, m."utcTimestamp", t0.name, t0.country, t1.name, t1.country
        ORDER BY "totalRounds" ${dir}
        LIMIT ${q.limit}
      `;
      return NextResponse.json({
        type: q.type,
        records: rows.map((r) => ({
          matchId: r.matchId,
          event: r.event,
          date: r.utcTimestamp,
          team0: r.team0Name,
          team0Country: r.team0Country,
          team1: r.team1Name,
          team1Country: r.team1Country,
          totalRounds: Number(r.totalRounds),
          mapCount: Number(r.mapCount),
        })),
      });
    }

    // longest_map sorts by round count (score0+score1) rather than
    // parsing the free-text `duration` string ("MM:SS") — round count
    // captures "longest" faithfully without a text-parsing risk; duration
    // is still returned for display. dominance sorts by round
    // differential instead.
    const orderBy =
      q.type === "dominance"
        ? Prisma.sql`ABS(mp."score0" - mp."score1") ${dir}`
        : Prisma.sql`(mp."score0" + mp."score1") ${dir}`;

    const rows = await prisma.$queryRaw<LongestMapRow[]>`
      SELECT
        mp."matchId", mp."gameId", mp."mapName", mp.duration,
        (mp."score0" + mp."score1") AS rounds,
        m.event, m."utcTimestamp",
        t0.name AS "team0Name", t0.country AS "team0Country",
        t1.name AS "team1Name", t1.country AS "team1Country",
        mp."score0", mp."score1"
      FROM maps mp
      JOIN matches m ON mp."matchId" = m.id
      LEFT JOIN teams t0 ON t0.id = m."team0Id"
      LEFT JOIN teams t1 ON t1.id = m."team1Id"
      WHERE mp."score0" IS NOT NULL AND mp."score1" IS NOT NULL AND mp."score0" <> mp."score1"
        ${yearFilter} ${regionFilter}
      ORDER BY ${orderBy}
      LIMIT ${q.limit}
    `;

    return NextResponse.json({
      type: q.type,
      records: rows.map((r) => ({
        matchId: r.matchId,
        gameId: r.gameId,
        mapName: r.mapName,
        duration: r.duration,
        rounds: r.rounds,
        overtimeRounds: r.rounds > REGULATION_ROUNDS ? r.rounds - REGULATION_ROUNDS : 0,
        event: r.event,
        date: r.utcTimestamp,
        team0: r.team0Name,
        team0Country: r.team0Country,
        team1: r.team1Name,
        team1Country: r.team1Country,
        score: { team0: r.score0, team1: r.score1 },
      })),
    });
  });
}
