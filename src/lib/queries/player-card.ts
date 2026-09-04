import { prisma } from "@/lib/db";
import { pctTo100 } from "@/lib/card-radar";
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

type RadarPercentiles = {
  fkPct: number | null;
  tradePct: number | null;
  clutchPct: number | null;
  assistPct: number | null;
  consistencyPct: number | null;
};

type PlayerAgg = {
  maps: number;
  fkAvg: number | null;
  tradeAvg: number | null;
  clutchAvg: number | null;
  assistAvg: number | null;
  acs: number | null;
  adr: number | null;
  kast: number | null;
  hsPct: number | null;
  clutchWins: number | null;
  kills: number;
  deaths: number;
  perfMaps: number;
};

/**
 * Percentile rank (0-1) of this player against every other eligible
 * player, for each of the 5 radar axes — computed against the population
 * of *players' own per-career averages*, not raw per-map values (an
 * earlier z-score version compared a player's multi-map average to the
 * per-map population mean/stdev, a grain mismatch that understated real
 * spread; see the comment on pctTo100 in card-radar.ts). Each metric's
 * PERCENT_RANK() runs over only the players who have that metric (a
 * player with zero performance-available maps has no fk_avg etc., and
 * must not be ranked as if their missing data were a real zero).
 * Consistency ranks ascending on rating stdev *descending* — the lowest
 * stdev (steadiest performer) should land at the top percentile, and
 * PERCENT_RANK() always assigns 1.0 (100th percentile) to the last row
 * in its ORDER BY, so ordering by stdev DESC puts the smallest stdev
 * last, at the top of the scale.
 */
async function getRadarPercentiles(id: number): Promise<RadarPercentiles> {
  const [row] = await prisma.$queryRawUnsafe<
    { fkPct: number | null; tradePct: number | null; clutchPct: number | null; assistPct: number | null; consistencyPct: number | null }[]
  >(
    `
    WITH per_player AS (
      SELECT
        pm."playerId",
        AVG(pm."fkAll"::float8) FILTER (WHERE mp."performanceAvailable") AS fk_avg,
        AVG((LN(pm."fkAll" + 1) - LN(pm."fdAll" + 1))) FILTER (WHERE mp."performanceAvailable") AS trade_avg,
        AVG(${CLUTCH_SCORE_SQL}::float8) FILTER (WHERE mp."performanceAvailable") AS clutch_avg,
        AVG(pm."assistsAll"::float8) FILTER (WHERE mp."performanceAvailable") AS assist_avg,
        (CASE WHEN COUNT(*) FILTER (WHERE mp."performanceAvailable" AND pm."ratingAll" IS NOT NULL) >= 5
          THEN STDDEV_SAMP(pm."ratingAll") FILTER (WHERE mp."performanceAvailable") END) AS rating_stdev
      FROM player_map pm
      JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
      GROUP BY pm."playerId"
    ),
    fk_ranked AS (SELECT "playerId", PERCENT_RANK() OVER (ORDER BY fk_avg) AS pct FROM per_player WHERE fk_avg IS NOT NULL),
    trade_ranked AS (SELECT "playerId", PERCENT_RANK() OVER (ORDER BY trade_avg) AS pct FROM per_player WHERE trade_avg IS NOT NULL),
    clutch_ranked AS (SELECT "playerId", PERCENT_RANK() OVER (ORDER BY clutch_avg) AS pct FROM per_player WHERE clutch_avg IS NOT NULL),
    assist_ranked AS (SELECT "playerId", PERCENT_RANK() OVER (ORDER BY assist_avg) AS pct FROM per_player WHERE assist_avg IS NOT NULL),
    consistency_ranked AS (SELECT "playerId", PERCENT_RANK() OVER (ORDER BY rating_stdev DESC) AS pct FROM per_player WHERE rating_stdev IS NOT NULL)
    SELECT
      fkr.pct AS "fkPct", tr.pct AS "tradePct", cr.pct AS "clutchPct", ar.pct AS "assistPct", cor.pct AS "consistencyPct"
    FROM per_player p
    LEFT JOIN fk_ranked fkr ON fkr."playerId" = p."playerId"
    LEFT JOIN trade_ranked tr ON tr."playerId" = p."playerId"
    LEFT JOIN clutch_ranked cr ON cr."playerId" = p."playerId"
    LEFT JOIN assist_ranked ar ON ar."playerId" = p."playerId"
    LEFT JOIN consistency_ranked cor ON cor."playerId" = p."playerId"
    WHERE p."playerId" = $1
    `,
    id,
  );

  return {
    fkPct: row?.fkPct ?? null,
    tradePct: row?.tradePct ?? null,
    clutchPct: row?.clutchPct ?? null,
    assistPct: row?.assistPct ?? null,
    consistencyPct: row?.consistencyPct ?? null,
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

  const [pct, agg, topAgent] = await Promise.all([
    getRadarPercentiles(id),
    getPlayerAgg(id),
    prisma.$queryRawUnsafe<{ agent: string }[]>(
      `SELECT pm."agents"[1] AS agent FROM player_map pm WHERE pm."playerId" = $1 AND pm."agents"[1] IS NOT NULL GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 1`,
      id,
    ),
  ]);

  const radar = [
    { label: "Entry", score: pct.fkPct !== null ? pctTo100(pct.fkPct) : null },
    { label: "Trading", score: pct.tradePct !== null ? pctTo100(pct.tradePct) : null },
    { label: "Clutch", score: pct.clutchPct !== null ? pctTo100(pct.clutchPct) : null },
    { label: "Utility", score: pct.assistPct !== null ? pctTo100(pct.assistPct) : null },
    { label: "Consistency", score: pct.consistencyPct !== null ? pctTo100(pct.consistencyPct) : null },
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
