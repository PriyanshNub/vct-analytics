import { prisma } from "@/lib/db";
import { zTo100 } from "@/lib/card-radar";
import { gated } from "@/lib/gating";
import { roleForAgent } from "@/lib/agent-roles";

// Same difficulty-weighted clutch score as etl/compute-mpr.ts — reused,
// not reinvented, so "Clutch" on the card means the same thing MPR does.
const CLUTCH_SCORE_SQL = `(
  COALESCE("clutch1v1", 0) * 1 + COALESCE("clutch1v2", 0) * 1.5 + COALESCE("clutch1v3", 0) * 2
  + COALESCE("clutch1v4", 0) * 2.5 + COALESCE("clutch1v5", 0) * 3
)`;
// Raw (unweighted) count of clutch situations won — for the "Clutch %"
// core stat, distinct from the difficulty-weighted CLUTCH_SCORE_SQL used
// for the radar axis.
const CLUTCH_COUNT_SQL = `(
  COALESCE("clutch1v1", 0) + COALESCE("clutch1v2", 0) + COALESCE("clutch1v3", 0)
  + COALESCE("clutch1v4", 0) + COALESCE("clutch1v5", 0)
)`;

type PopStats = {
  fkMean: number;
  fkStd: number;
  tradeMean: number;
  tradeStd: number;
  clutchMean: number;
  clutchStd: number;
  assistMean: number;
  assistStd: number;
  consistencyMean: number; // mean of per-player rating stdev
  consistencyStd: number;
};

type PlayerAgg = {
  maps: number;
  fkAvg: number | null;
  tradeAvg: number | null;
  clutchAvg: number | null;
  assistAvg: number | null;
  ratingStdev: number | null;
  ratingStdevMaps: number;
  acs: number | null;
  adr: number | null;
  kast: number | null;
  hsPct: number | null;
  clutchWins: number | null;
  kills: number;
  deaths: number;
  perfMaps: number;
};

async function getPopulationStats(): Promise<PopStats> {
  const [row] = await prisma.$queryRawUnsafe<
    { fkMean: number; fkStd: number; tradeMean: number; tradeStd: number; clutchMean: number; clutchStd: number; assistMean: number; assistStd: number }[]
  >(`
    SELECT
      AVG(pm."fkAll"::float8) AS "fkMean", STDDEV_SAMP(pm."fkAll"::float8) AS "fkStd",
      AVG((LN(pm."fkAll" + 1) - LN(pm."fdAll" + 1))) AS "tradeMean",
      STDDEV_SAMP((LN(pm."fkAll" + 1) - LN(pm."fdAll" + 1))) AS "tradeStd",
      AVG(${CLUTCH_SCORE_SQL}::float8) AS "clutchMean", STDDEV_SAMP(${CLUTCH_SCORE_SQL}::float8) AS "clutchStd",
      AVG(pm."assistsAll"::float8) AS "assistMean", STDDEV_SAMP(pm."assistsAll"::float8) AS "assistStd"
    FROM player_map pm
    JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
    WHERE mp."performanceAvailable" AND pm."fkAll" IS NOT NULL
  `);

  const [consistencyRow] = await prisma.$queryRawUnsafe<{ mean: number; std: number }[]>(`
    WITH per_player AS (
      SELECT pm."playerId", STDDEV_SAMP(pm."ratingAll") AS rating_stdev, COUNT(*) AS n
      FROM player_map pm
      JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
      WHERE mp."performanceAvailable" AND pm."ratingAll" IS NOT NULL
      GROUP BY pm."playerId"
      HAVING COUNT(*) >= 5
    )
    SELECT AVG(rating_stdev) AS mean, STDDEV_SAMP(rating_stdev) AS std FROM per_player
  `);

  return {
    fkMean: row.fkMean,
    fkStd: row.fkStd,
    tradeMean: row.tradeMean,
    tradeStd: row.tradeStd,
    clutchMean: row.clutchMean,
    clutchStd: row.clutchStd,
    assistMean: row.assistMean,
    assistStd: row.assistStd,
    consistencyMean: consistencyRow?.mean ?? 0,
    consistencyStd: consistencyRow?.std ?? 1,
  };
}

async function getPlayerAgg(id: number): Promise<PlayerAgg> {
  const [row] = await prisma.$queryRawUnsafe<
    {
      maps: bigint;
      perfMaps: bigint;
      fkAvg: number | null;
      tradeAvg: number | null;
      clutchAvg: number | null;
      assistAvg: number | null;
      ratingStdev: number | null;
      ratingStdevMaps: bigint;
      acs: number | null;
      adr: number | null;
      kast: number | null;
      hsPct: number | null;
      clutchWins: number | null;
      kills: bigint;
      deaths: bigint;
    }[]
  >(
    `
    SELECT
      COUNT(*)::bigint AS maps,
      COUNT(*) FILTER (WHERE mp."performanceAvailable")::bigint AS "perfMaps",
      AVG(pm."fkAll"::float8) FILTER (WHERE mp."performanceAvailable") AS "fkAvg",
      AVG((LN(pm."fkAll" + 1) - LN(pm."fdAll" + 1))) FILTER (WHERE mp."performanceAvailable") AS "tradeAvg",
      AVG(${CLUTCH_SCORE_SQL}::float8) FILTER (WHERE mp."performanceAvailable") AS "clutchAvg",
      AVG(pm."assistsAll"::float8) FILTER (WHERE mp."performanceAvailable") AS "assistAvg",
      (SELECT STDDEV_SAMP(pm2."ratingAll") FROM player_map pm2 JOIN maps mp2 ON pm2."matchId"=mp2."matchId" AND pm2."gameId"=mp2."gameId" WHERE pm2."playerId" = $1 AND mp2."performanceAvailable" AND pm2."ratingAll" IS NOT NULL) AS "ratingStdev",
      (SELECT COUNT(*)::bigint FROM player_map pm2 JOIN maps mp2 ON pm2."matchId"=mp2."matchId" AND pm2."gameId"=mp2."gameId" WHERE pm2."playerId" = $1 AND mp2."performanceAvailable" AND pm2."ratingAll" IS NOT NULL) AS "ratingStdevMaps",
      AVG(pm."acsAll"::float8) FILTER (WHERE mp."performanceAvailable") AS acs,
      AVG(pm."adrAll"::float8) FILTER (WHERE mp."performanceAvailable") AS adr,
      AVG(pm."kastAll"::float8) FILTER (WHERE mp."performanceAvailable") AS kast,
      AVG(pm."hsPctAll"::float8) FILTER (WHERE mp."performanceAvailable") AS "hsPct",
      (SUM(${CLUTCH_COUNT_SQL}) FILTER (WHERE mp."performanceAvailable"))::int AS "clutchWins",
      COALESCE(SUM(pm."killsAll"), 0)::bigint AS kills,
      COALESCE(SUM(pm."deathsAll"), 0)::bigint AS deaths
    FROM player_map pm
    JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
    WHERE pm."playerId" = $1
    `,
    id,
  );

  return {
    maps: Number(row.maps),
    perfMaps: Number(row.perfMaps),
    fkAvg: row.fkAvg,
    tradeAvg: row.tradeAvg,
    clutchAvg: row.clutchAvg,
    assistAvg: row.assistAvg,
    ratingStdev: row.ratingStdev,
    ratingStdevMaps: Number(row.ratingStdevMaps),
    acs: row.acs,
    adr: row.adr,
    kast: row.kast,
    hsPct: row.hsPct,
    clutchWins: row.clutchWins,
    kills: Number(row.kills),
    deaths: Number(row.deaths),
  };
}

export async function getPlayerCard(id: number) {
  const player = await prisma.player.findUnique({ where: { id } });
  if (!player) return null;

  const [pop, agg, topAgent] = await Promise.all([
    getPopulationStats(),
    getPlayerAgg(id),
    prisma.$queryRawUnsafe<{ agent: string }[]>(
      `SELECT pm."agents"[1] AS agent FROM player_map pm WHERE pm."playerId" = $1 AND pm."agents"[1] IS NOT NULL GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 1`,
      id,
    ),
  ]);

  const z = (value: number | null, mean: number, std: number) =>
    value === null || std === 0 ? null : (value - mean) / std;

  const radar = [
    { label: "Entry", score: agg.fkAvg !== null ? zTo100(z(agg.fkAvg, pop.fkMean, pop.fkStd)!) : null },
    { label: "Trading", score: agg.tradeAvg !== null ? zTo100(z(agg.tradeAvg, pop.tradeMean, pop.tradeStd)!) : null },
    { label: "Clutch", score: agg.clutchAvg !== null ? zTo100(z(agg.clutchAvg, pop.clutchMean, pop.clutchStd)!) : null },
    { label: "Utility", score: agg.assistAvg !== null ? zTo100(z(agg.assistAvg, pop.assistMean, pop.assistStd)!) : null },
    {
      label: "Consistency",
      score:
        agg.ratingStdev !== null && agg.ratingStdevMaps >= 5
          ? zTo100(-z(agg.ratingStdev, pop.consistencyMean, pop.consistencyStd)!)
          : null,
    },
  ];

  return {
    id: player.id,
    handle: player.handle,
    country: player.country,
    role: roleForAgent(topAgent[0]?.agent),
    maps: agg.maps,
    kd: agg.deaths > 0 ? agg.kills / agg.deaths : agg.kills,
    stats: {
      acs: gated(agg.acs, agg.perfMaps > 0),
      adr: gated(agg.adr, agg.perfMaps > 0),
      kast: gated(agg.kast, agg.perfMaps > 0),
      hsPct: gated(agg.hsPct, agg.perfMaps > 0),
      clutchPct: gated(
        agg.clutchWins !== null && agg.maps > 0 ? agg.clutchWins / agg.maps : null,
        agg.perfMaps > 0,
      ),
    },
    radar,
  };
}

export type PlayerCard = NonNullable<Awaited<ReturnType<typeof getPlayerCard>>>;
