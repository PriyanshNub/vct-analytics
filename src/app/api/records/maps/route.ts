import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { handleApiRoute } from "@/lib/api-response";
import { yearSchema, regionSchema, parseParams } from "@/lib/validation";

const querySchema = z.object({
  type: z.enum(["longest_map", "longest_series", "dominance"]).default("longest_map"),
  year: yearSchema,
  region: regionSchema,
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

type LongestMapRow = {
  matchId: string;
  gameId: string;
  mapName: string | null;
  duration: string | null;
  rounds: number;
  event: string | null;
  utcTimestamp: Date | null;
  team0Name: string | null;
  team1Name: string | null;
  score0: number | null;
  score1: number | null;
};

type LongestSeriesRow = {
  matchId: string;
  event: string | null;
  utcTimestamp: Date | null;
  team0Name: string | null;
  team1Name: string | null;
  totalRounds: bigint;
  mapCount: bigint;
};

export async function GET(req: NextRequest) {
  return handleApiRoute(async () => {
    const q = parseParams(querySchema, req.nextUrl.searchParams);
    const yearFilter = q.year ? Prisma.sql`AND EXTRACT(YEAR FROM m."utcTimestamp") = ${q.year}` : Prisma.empty;
    const regionFilter = q.region ? Prisma.sql`AND m.region = ${q.region}` : Prisma.empty;

    if (q.type === "longest_series") {
      const rows = await prisma.$queryRaw<LongestSeriesRow[]>`
        SELECT
          m.id AS "matchId", m.event, m."utcTimestamp",
          t0.name AS "team0Name", t1.name AS "team1Name",
          SUM(mp."score0" + mp."score1")::bigint AS "totalRounds",
          COUNT(*)::bigint AS "mapCount"
        FROM matches m
        JOIN maps mp ON mp."matchId" = m.id
        LEFT JOIN teams t0 ON t0.id = m."team0Id"
        LEFT JOIN teams t1 ON t1.id = m."team1Id"
        WHERE mp."score0" IS NOT NULL AND mp."score1" IS NOT NULL ${yearFilter} ${regionFilter}
        GROUP BY m.id, m.event, m."utcTimestamp", t0.name, t1.name
        ORDER BY "totalRounds" DESC
        LIMIT ${q.limit}
      `;
      return NextResponse.json({
        type: q.type,
        records: rows.map((r) => ({
          matchId: r.matchId,
          event: r.event,
          date: r.utcTimestamp,
          team0: r.team0Name,
          team1: r.team1Name,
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
    const orderBy = q.type === "dominance" ? Prisma.raw(`ABS(mp."score0" - mp."score1") DESC`) : Prisma.raw(`(mp."score0" + mp."score1") DESC`);

    const rows = await prisma.$queryRaw<LongestMapRow[]>`
      SELECT
        mp."matchId", mp."gameId", mp."mapName", mp.duration,
        (mp."score0" + mp."score1") AS rounds,
        m.event, m."utcTimestamp",
        t0.name AS "team0Name", t1.name AS "team1Name",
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
        event: r.event,
        date: r.utcTimestamp,
        team0: r.team0Name,
        team1: r.team1Name,
        score: { team0: r.score0, team1: r.score1 },
      })),
    });
  });
}
