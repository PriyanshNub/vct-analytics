import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { activeFilter, JOIN_MAP_AND_MATCH } from "@/server/sql";

export const careerLeaderboardsSchema = z.object({
  show: z.enum(["players", "teams"]).default("players"),
  era: z.enum(["all", "21-22", "23plus"]).default("all"),
  active: z.coerce.boolean().default(false),
});

type Params = z.infer<typeof careerLeaderboardsSchema>;

// Keeps a 2-map fluke off the rate-based lists (Rating, ACS, KAST, ...).
const MIN_MAPS = 10;

type CareerRow = {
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

/** Career totals, identical for a player or a team's whole roster. */
const CAREER_TOTALS = Prisma.sql`
  COALESCE(SUM(pm."killsAll"), 0)::bigint AS kills,
  COALESCE(SUM(pm."deathsAll"), 0)::bigint AS deaths,
  COALESCE(SUM(pm."assistsAll"), 0)::bigint AS assists,
  COALESCE(SUM(pm."fkAll") FILTER (WHERE mp."performanceAvailable"), 0)::bigint AS fk,
  COALESCE(SUM(pm."fdAll") FILTER (WHERE mp."performanceAvailable"), 0)::bigint AS fd,
  COALESCE(SUM(pm."fiveK") FILTER (WHERE mp."performanceAvailable"), 0)::bigint AS aces,
  COALESCE(SUM(
    COALESCE(pm."clutch1v1",0) + 2*COALESCE(pm."clutch1v2",0) + 3*COALESCE(pm."clutch1v3",0)
    + 4*COALESCE(pm."clutch1v4",0) + 5*COALESCE(pm."clutch1v5",0)
  ) FILTER (WHERE mp."performanceAvailable"), 0)::bigint AS "clutchScore",
  COUNT(*) FILTER (WHERE mp."performanceAvailable")::bigint AS "perfMaps",
  COALESCE(SUM(mp."score0" + mp."score1") FILTER (WHERE mp."performanceAvailable"), 0)::bigint AS "perfRounds",
  SUM(pm."acsAll"::float8) FILTER (WHERE mp."performanceAvailable") AS "acsSum",
  SUM(pm."kastAll"::float8) FILTER (WHERE mp."performanceAvailable") AS "kastSum",
  SUM(pm."hsPctAll"::float8) FILTER (WHERE mp."performanceAvailable") AS "hsPctSum",
  SUM(pm."ratingAll") FILTER (WHERE mp."performanceAvailable") AS "ratingSum",
  SUM(pm."adrAll"::float8 * (mp."score0" + mp."score1")) FILTER (WHERE mp."performanceAvailable") AS "adrWeightedSum"
`;

function eraFilter(era: Params["era"]): Prisma.Sql {
  if (era === "21-22") return Prisma.sql`AND EXTRACT(YEAR FROM m."utcTimestamp") IN (2021, 2022)`;
  if (era === "23plus") return Prisma.sql`AND EXTRACT(YEAR FROM m."utcTimestamp") >= 2023`;
  return Prisma.empty;
}

function queryPlayers({ era, active }: Params) {
  return prisma.$queryRaw<CareerRow[]>`
    SELECT
      p.id, p.handle AS name, p.country,
      COUNT(*)::bigint AS maps,
      COALESCE(SUM(mp."score0" + mp."score1"), 0)::bigint AS rounds,
      ${CAREER_TOTALS}
    FROM players p
    JOIN player_map pm ON pm."playerId" = p.id
    ${JOIN_MAP_AND_MATCH}
    WHERE 1=1 ${eraFilter(era)}
    GROUP BY p.id, p.handle, p.country
    HAVING COUNT(*) >= ${MIN_MAPS} ${activeFilter(active)}
  `;
}

function queryTeams({ era, active }: Params) {
  // team_maps has one row per team per map. Summing rounds straight off
  // player_map would count each map once per roster player (5x too many).
  return prisma.$queryRaw<CareerRow[]>`
    WITH team_maps AS (
      SELECT DISTINCT pm."teamId", pm."matchId", pm."gameId", mp."score0", mp."score1"
      FROM player_map pm
      ${JOIN_MAP_AND_MATCH}
      WHERE pm."teamId" IS NOT NULL ${eraFilter(era)}
    ),
    team_grain AS (
      SELECT "teamId",
        COUNT(*)::bigint AS maps,
        COALESCE(SUM("score0" + "score1"), 0)::bigint AS rounds
      FROM team_maps
      GROUP BY "teamId"
    )
    SELECT
      t.id, t.name, t.country,
      tg.maps, tg.rounds,
      ${CAREER_TOTALS}
    FROM teams t
    JOIN team_grain tg ON tg."teamId" = t.id
    JOIN player_map pm ON pm."teamId" = t.id
    ${JOIN_MAP_AND_MATCH}
    WHERE 1=1 ${eraFilter(era)}
    GROUP BY t.id, t.name, t.country, tg.maps, tg.rounds
    HAVING tg.maps >= ${MIN_MAPS} ${activeFilter(active)}
  `;
}

/** a / b, or null when there is nothing to divide by. */
const ratio = (a: number | bigint | null, b: number | bigint) => (Number(b) > 0 ? Number(a) / Number(b) : null);

// Each leaderboard is just "which number do we rank by".
const VOLUME = {
  kills: (r: CareerRow) => Number(r.kills),
  firstKills: (r: CareerRow) => Number(r.fk),
  assists: (r: CareerRow) => Number(r.assists),
  plusMinus: (r: CareerRow) => Number(r.kills) - Number(r.deaths),
  aces: (r: CareerRow) => Number(r.aces),
  clutchScore: (r: CareerRow) => Number(r.clutchScore),
  mapsPlayed: (r: CareerRow) => Number(r.maps),
  roundsPlayed: (r: CareerRow) => Number(r.rounds),
};

const EFFICIENCY = {
  rating: (r: CareerRow) => ratio(r.ratingSum, r.perfMaps),
  trueAdr: (r: CareerRow) => ratio(r.adrWeightedSum, r.perfRounds),
  acs: (r: CareerRow) => ratio(r.acsSum, r.perfMaps),
  kpr: (r: CareerRow) => ratio(r.kills, r.rounds),
  kd: (r: CareerRow) => ratio(r.kills, r.deaths) ?? (Number(r.kills) > 0 ? Number(r.kills) : null),
  kast: (r: CareerRow) => ratio(r.kastSum, r.perfMaps),
  fkRate: (r: CareerRow) => ratio(r.fk, Number(r.fk) + Number(r.fd)),
  hsPct: (r: CareerRow) => ratio(r.hsPctSum, r.perfMaps),
};

export type LeaderboardEntry = { id: number; name: string; country: string | null; value: number };

export type CareerLeaderboards = {
  volume: Record<keyof typeof VOLUME, LeaderboardEntry[]>;
  efficiency: Record<keyof typeof EFFICIENCY, LeaderboardEntry[]>;
};

function top10(rows: CareerRow[], value: (r: CareerRow) => number | null): LeaderboardEntry[] {
  return rows
    .map((r) => ({ id: r.id, name: r.name, country: r.country, value: value(r) }))
    .filter((e): e is LeaderboardEntry => e.value !== null)
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);
}

function rankAll<K extends string>(rows: CareerRow[], metrics: Record<K, (r: CareerRow) => number | null>) {
  return Object.fromEntries(
    Object.entries<(r: CareerRow) => number | null>(metrics).map(([name, value]) => [name, top10(rows, value)]),
  ) as Record<K, LeaderboardEntry[]>;
}

export async function getCareerLeaderboards(params: Params) {
  const rows = params.show === "players" ? await queryPlayers(params) : await queryTeams(params);
  return { show: params.show, era: params.era, volume: rankAll(rows, VOLUME), efficiency: rankAll(rows, EFFICIENCY) };
}
