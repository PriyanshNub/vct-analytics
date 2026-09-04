import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { handleApiRoute } from "@/lib/api-response";
import { parseParams } from "@/lib/validation";

const querySchema = z.object({
  show: z.enum(["players", "teams"]).default("players"),
  era: z.enum(["all", "21-22", "23plus"]).default("all"),
  active: z.coerce.boolean().default(false),
});

// A career-records floor, not a user-facing filter (unlike /api/stats'
// Min Maps) — keeps a 2-map fluke off the rate-based lists (Rating/ACS/
// KAST/True ADR) without hiding anyone from the volume counts, which
// aren't sensitive to a low map count the way an average is.
const MIN_MAPS = 10;

function eraFilterSql(era: "all" | "21-22" | "23plus"): Prisma.Sql {
  if (era === "21-22") return Prisma.sql`AND EXTRACT(YEAR FROM m."utcTimestamp") IN (2021, 2022)`;
  if (era === "23plus") return Prisma.sql`AND EXTRACT(YEAR FROM m."utcTimestamp") >= 2023`;
  return Prisma.empty;
}

const activeFilterSql = (active: boolean): Prisma.Sql =>
  active ? Prisma.sql`AND MAX(m."utcTimestamp") >= CURRENT_DATE - INTERVAL '12 months'` : Prisma.empty;

type Row = {
  id: number;
  name: string;
  country: string | null;
  maps: bigint;
  rounds: bigint;
  kills: bigint;
  deaths: bigint;
  assists: bigint;
  fk: bigint;
  fd: bigint;
  aces: bigint;
  clutchScore: bigint;
  perfMaps: bigint;
  perfRounds: bigint;
  acsSum: number | null;
  kastSum: number | null;
  hsPctSum: number | null;
  ratingSum: number | null;
  adrWeightedSum: number | null;
};

type Entry = { id: number; name: string; country: string | null; value: number };

function top10(rows: Row[], value: (r: Row) => number | null): Entry[] {
  return rows
    .map((r) => ({ id: r.id, name: r.name, country: r.country, value: value(r) }))
    .filter((e): e is Entry => e.value !== null)
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);
}

export async function GET(req: NextRequest) {
  return handleApiRoute(async () => {
    const q = parseParams(querySchema, req.nextUrl.searchParams);
    const eraFilter = eraFilterSql(q.era);
    const activeFilter = activeFilterSql(q.active);

    const rows =
      q.show === "players"
        ? await prisma.$queryRaw<Row[]>`
      SELECT
        p.id, p.handle AS name, p.country,
        COUNT(*)::bigint AS maps,
        COALESCE(SUM(mp."score0" + mp."score1"), 0)::bigint AS rounds,
        COALESCE(SUM(pm."killsAll"), 0)::bigint AS kills,
        COALESCE(SUM(pm."deathsAll"), 0)::bigint AS deaths,
        COALESCE(SUM(pm."assistsAll"), 0)::bigint AS assists,
        COALESCE(SUM(pm."fkAll") FILTER (WHERE mp."performanceAvailable"), 0)::bigint AS fk,
        COALESCE(SUM(pm."fdAll") FILTER (WHERE mp."performanceAvailable"), 0)::bigint AS fd,
        COALESCE(SUM(pm."fiveK") FILTER (WHERE mp."performanceAvailable"), 0)::bigint AS aces,
        COALESCE(SUM(
          COALESCE(pm."clutch1v1",0) + 2*COALESCE(pm."clutch1v2",0) + 3*COALESCE(pm."clutch1v3",0) + 4*COALESCE(pm."clutch1v4",0) + 5*COALESCE(pm."clutch1v5",0)
        ) FILTER (WHERE mp."performanceAvailable"), 0)::bigint AS "clutchScore",
        COUNT(*) FILTER (WHERE mp."performanceAvailable")::bigint AS "perfMaps",
        COALESCE(SUM(mp."score0" + mp."score1") FILTER (WHERE mp."performanceAvailable"), 0)::bigint AS "perfRounds",
        SUM(pm."acsAll"::float8) FILTER (WHERE mp."performanceAvailable") AS "acsSum",
        SUM(pm."kastAll"::float8) FILTER (WHERE mp."performanceAvailable") AS "kastSum",
        SUM(pm."hsPctAll"::float8) FILTER (WHERE mp."performanceAvailable") AS "hsPctSum",
        SUM(pm."ratingAll") FILTER (WHERE mp."performanceAvailable") AS "ratingSum",
        SUM(pm."adrAll"::float8 * (mp."score0" + mp."score1")) FILTER (WHERE mp."performanceAvailable") AS "adrWeightedSum"
      FROM players p
      JOIN player_map pm ON pm."playerId" = p.id
      JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
      JOIN matches m ON pm."matchId" = m.id
      WHERE 1=1 ${eraFilter}
      GROUP BY p.id, p.handle, p.country
      HAVING COUNT(*) >= ${MIN_MAPS} ${activeFilter}
    `
        : await prisma.$queryRaw<Row[]>`
      WITH team_maps AS (
        SELECT DISTINCT pm."teamId", pm."matchId", pm."gameId", mp."score0", mp."score1", mp."performanceAvailable"
        FROM player_map pm
        JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
        JOIN matches m ON pm."matchId" = m.id
        WHERE pm."teamId" IS NOT NULL ${eraFilter}
      ),
      team_grain AS (
        -- One row per team per map (not per roster player) — a 5-player
        -- roster contributes up to 5 player_map rows per map, so summing
        -- rounds straight off the join below would overcount 5x. This
        -- feeds "maps"/"rounds" (a team-identity count: how many maps/
        -- rounds did this team actually play, used for Maps/Rounds
        -- Played and Kills-Per-Round). It deliberately does NOT feed the
        -- True ADR denominator below — that one stays on the same
        -- roster-appearance grain as its numerator (adrWeightedSum, a sum
        -- over individual roster player-map rows), consistent with this
        -- project's "team rate stat = average of the roster's individual
        -- performances" definition (documented in /api/stats).
        SELECT "teamId",
          COUNT(*)::bigint AS maps,
          COALESCE(SUM("score0" + "score1"), 0)::bigint AS rounds
        FROM team_maps
        GROUP BY "teamId"
      )
      SELECT
        t.id, t.name, NULL::text AS country,
        tg.maps, tg.rounds,
        COALESCE(SUM(pm."killsAll"), 0)::bigint AS kills,
        COALESCE(SUM(pm."deathsAll"), 0)::bigint AS deaths,
        COALESCE(SUM(pm."assistsAll"), 0)::bigint AS assists,
        COALESCE(SUM(pm."fkAll") FILTER (WHERE mp."performanceAvailable"), 0)::bigint AS fk,
        COALESCE(SUM(pm."fdAll") FILTER (WHERE mp."performanceAvailable"), 0)::bigint AS fd,
        COALESCE(SUM(pm."fiveK") FILTER (WHERE mp."performanceAvailable"), 0)::bigint AS aces,
        COALESCE(SUM(
          COALESCE(pm."clutch1v1",0) + 2*COALESCE(pm."clutch1v2",0) + 3*COALESCE(pm."clutch1v3",0) + 4*COALESCE(pm."clutch1v4",0) + 5*COALESCE(pm."clutch1v5",0)
        ) FILTER (WHERE mp."performanceAvailable"), 0)::bigint AS "clutchScore",
        COUNT(*) FILTER (WHERE mp."performanceAvailable")::bigint AS "perfMaps",
        COALESCE(SUM(mp."score0" + mp."score1") FILTER (WHERE mp."performanceAvailable"), 0)::bigint AS "perfRounds",
        SUM(pm."acsAll"::float8) FILTER (WHERE mp."performanceAvailable") AS "acsSum",
        SUM(pm."kastAll"::float8) FILTER (WHERE mp."performanceAvailable") AS "kastSum",
        SUM(pm."hsPctAll"::float8) FILTER (WHERE mp."performanceAvailable") AS "hsPctSum",
        SUM(pm."ratingAll") FILTER (WHERE mp."performanceAvailable") AS "ratingSum",
        SUM(pm."adrAll"::float8 * (mp."score0" + mp."score1")) FILTER (WHERE mp."performanceAvailable") AS "adrWeightedSum"
      FROM teams t
      JOIN team_grain tg ON tg."teamId" = t.id
      JOIN player_map pm ON pm."teamId" = t.id
      JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
      JOIN matches m ON pm."matchId" = m.id
      WHERE 1=1 ${eraFilter}
      GROUP BY t.id, t.name, tg.maps, tg.rounds
      HAVING tg.maps >= ${MIN_MAPS} ${activeFilter}
    `;

    const rating = (r: Row) => (Number(r.perfMaps) > 0 ? Number(r.ratingSum) / Number(r.perfMaps) : null);
    const acs = (r: Row) => (Number(r.perfMaps) > 0 ? Number(r.acsSum) / Number(r.perfMaps) : null);
    const kast = (r: Row) => (Number(r.perfMaps) > 0 ? Number(r.kastSum) / Number(r.perfMaps) : null);
    const hsPct = (r: Row) => (Number(r.perfMaps) > 0 ? Number(r.hsPctSum) / Number(r.perfMaps) : null);
    const trueAdr = (r: Row) => (Number(r.perfRounds) > 0 ? Number(r.adrWeightedSum) / Number(r.perfRounds) : null);
    const kpr = (r: Row) => (Number(r.rounds) > 0 ? Number(r.kills) / Number(r.rounds) : null);
    const kd = (r: Row) => (Number(r.deaths) > 0 ? Number(r.kills) / Number(r.deaths) : Number(r.kills) > 0 ? Number(r.kills) : null);
    const fkRate = (r: Row) =>
      Number(r.fk) + Number(r.fd) > 0 ? Number(r.fk) / (Number(r.fk) + Number(r.fd)) : null;

    return NextResponse.json({
      show: q.show,
      era: q.era,
      volume: {
        kills: top10(rows, (r) => Number(r.kills)),
        firstKills: top10(rows, (r) => Number(r.fk)),
        assists: top10(rows, (r) => Number(r.assists)),
        plusMinus: top10(rows, (r) => Number(r.kills) - Number(r.deaths)),
        aces: top10(rows, (r) => Number(r.aces)),
        clutchScore: top10(rows, (r) => Number(r.clutchScore)),
        mapsPlayed: top10(rows, (r) => Number(r.maps)),
        roundsPlayed: top10(rows, (r) => Number(r.rounds)),
      },
      efficiency: {
        rating: top10(rows, rating),
        trueAdr: top10(rows, trueAdr),
        acs: top10(rows, acs),
        kpr: top10(rows, kpr),
        kd: top10(rows, kd),
        kast: top10(rows, kast),
        fkRate: top10(rows, fkRate),
        hsPct: top10(rows, hsPct),
      },
    });
  });
}
