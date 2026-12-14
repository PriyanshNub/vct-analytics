import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { limitSchema, regionSchema, yearSchema } from "@/server/params";
import { regionFilter, sortDirection, yearFilter } from "@/server/sql";

export const mapRecordsSchema = z.object({
  type: z.enum(["longest_map", "longest_series", "dominance"]).default("longest_map"),
  sort: z.enum(["most", "fewest"]).default("most"),
  year: yearSchema,
  region: regionSchema,
  limit: limitSchema(50),
});

type Params = z.infer<typeof mapRecordsSchema>;

/** Rounds beyond 24 are overtime: 13-12 can't happen in regulation. */
const REGULATION_ROUNDS = 24;

type BaseRow = {
  matchId: string;
  event: string | null;
  utcTimestamp: Date | null;
  team0Name: string | null;
  team0Country: string | null;
  team1Name: string | null;
  team1Country: string | null;
};
type MapRow = BaseRow & {
  gameId: string;
  mapName: string | null;
  duration: string | null;
  rounds: number;
  score0: number | null;
  score1: number | null;
};
type SeriesRow = BaseRow & { totalRounds: bigint; mapCount: bigint };

function toMatchInfo(r: BaseRow) {
  return {
    matchId: r.matchId,
    event: r.event,
    date: r.utcTimestamp,
    team0: r.team0Name,
    team0Country: r.team0Country,
    team1: r.team1Name,
    team1Country: r.team1Country,
  };
}

async function longestSeries({ sort, year, region, limit }: Params) {
  const rows = await prisma.$queryRaw<SeriesRow[]>`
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
    WHERE mp."score0" IS NOT NULL AND mp."score1" IS NOT NULL ${yearFilter(year)} ${regionFilter(region)}
    GROUP BY m.id, m.event, m."utcTimestamp", t0.name, t0.country, t1.name, t1.country
    ORDER BY "totalRounds" ${sortDirection(sort === "fewest")}
    LIMIT ${limit}
  `;

  return rows.map((r) => ({
    ...toMatchInfo(r),
    totalRounds: Number(r.totalRounds),
    mapCount: Number(r.mapCount),
  }));
}

/** "longest_map" ranks by total rounds, "dominance" by round difference. */
async function singleMaps({ type, sort, year, region, limit }: Params) {
  const metric =
    type === "dominance" ? Prisma.sql`ABS(mp."score0" - mp."score1")` : Prisma.sql`(mp."score0" + mp."score1")`;

  const rows = await prisma.$queryRaw<MapRow[]>`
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
      ${yearFilter(year)} ${regionFilter(region)}
    ORDER BY ${metric} ${sortDirection(sort === "fewest")}
    LIMIT ${limit}
  `;

  return rows.map((r) => ({
    ...toMatchInfo(r),
    gameId: r.gameId,
    mapName: r.mapName,
    duration: r.duration,
    rounds: r.rounds,
    overtimeRounds: Math.max(0, r.rounds - REGULATION_ROUNDS),
    score: { team0: r.score0, team1: r.score1 },
  }));
}

/** One shape for the client: series rows and map rows fill different fields. */
export type MapRecord = {
  matchId: string;
  event: string | null;
  date: string | null;
  team0: string | null;
  team0Country: string | null;
  team1: string | null;
  team1Country: string | null;
  gameId?: string;
  mapName?: string | null;
  rounds?: number;
  overtimeRounds?: number;
  score?: { team0: number | null; team1: number | null };
  totalRounds?: number;
  mapCount?: number;
};

export async function getMapRecords(params: Params) {
  const records = params.type === "longest_series" ? await longestSeries(params) : await singleMaps(params);
  return { type: params.type, records };
}
