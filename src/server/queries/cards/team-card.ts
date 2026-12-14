import { prisma } from "@/server/db";
import { toRadarMetric } from "@/lib/card-radar";
import { gated } from "@/lib/gating";

type RadarPercentiles = Partial<{
  atkPct: number | null;
  defPct: number | null;
  pistolPct: number | null;
  acsPct: number | null;
  consistencyPct: number | null;
}>;

type TeamAgg = {
  maps: number;
  wins: number;
  attackRounds: number;
  attackWins: number;
  defenseRounds: number;
  defenseWins: number;
  pistolRounds: number;
  pistolWins: number;
  roundDiff: number;
  acs: number | null;
  perfMaps: number;
};

/**
 * Percentile rank (0-1) of this team against every other eligible team,
 * for each of the 5 radar axes — same PERCENT_RANK()-based approach as
 * getRadarPercentiles in player-card.ts (see toRadarMetric in
 * card-radar.ts for why percentile replaced a z-score scale). Unlike the
 * player version, these population CTEs were already at team grain (one
 * row per team), so this is purely the percentile swap, not a grain fix.
 */
async function getRadarPercentiles(id: number): Promise<RadarPercentiles> {
  const [row] = await prisma.$queryRaw<RadarPercentiles[]>`
    WITH team_acs AS (
      SELECT pm."teamId", AVG(pm."acsAll"::float8) AS acs
      FROM player_map pm
      JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
      WHERE mp."performanceAvailable" AND pm."teamId" IS NOT NULL
      GROUP BY pm."teamId"
    ),
    team_map_diff AS (
      SELECT t.id AS "teamId",
        (CASE WHEN m."team0Id" = t.id THEN mp."score0" - mp."score1" ELSE mp."score1" - mp."score0" END) AS diff
      FROM teams t
      JOIN matches m ON m."team0Id" = t.id OR m."team1Id" = t.id
      JOIN maps mp ON mp."matchId" = m.id
      WHERE mp."score0" IS NOT NULL AND mp."score1" IS NOT NULL
    ),
    team_consistency AS (
      SELECT "teamId", STDDEV_SAMP(diff) AS diff_stdev
      FROM team_map_diff
      GROUP BY "teamId"
      HAVING COUNT(*) >= 5
    ),
    -- One pass over every round, from BOTH teams' perspective at once
    -- (team0's resolved side/win, then team1's) — much cheaper than
    -- resolving side-per-team 225 times. Same "side records the winner's
    -- side" resolution as getTeamAgg below.
    round_persp AS (
      SELECT m."team0Id" AS "teamId",
        (CASE WHEN r."winnerTeam" = 0 THEN r.side ELSE (CASE WHEN r.side = 'attack' THEN 'defense' ELSE 'attack' END) END) AS side,
        (r."winnerTeam" = 0) AS won, r."roundNum"
      FROM rounds r JOIN matches m ON r."matchId" = m.id
      WHERE m."team0Id" IS NOT NULL
      UNION ALL
      SELECT m."team1Id" AS "teamId",
        (CASE WHEN r."winnerTeam" = 1 THEN r.side ELSE (CASE WHEN r.side = 'attack' THEN 'defense' ELSE 'attack' END) END) AS side,
        (r."winnerTeam" = 1) AS won, r."roundNum"
      FROM rounds r JOIN matches m ON r."matchId" = m.id
      WHERE m."team1Id" IS NOT NULL
    ),
    team_rates AS (
      SELECT "teamId",
        COUNT(*) FILTER (WHERE side = 'attack') AS atk_rounds,
        COUNT(*) FILTER (WHERE side = 'attack' AND won) AS atk_wins,
        COUNT(*) FILTER (WHERE side = 'defense') AS def_rounds,
        COUNT(*) FILTER (WHERE side = 'defense' AND won) AS def_wins,
        COUNT(*) FILTER (WHERE "roundNum" IN (1, 13)) AS pistol_rounds,
        COUNT(*) FILTER (WHERE "roundNum" IN (1, 13) AND won) AS pistol_wins
      FROM round_persp
      GROUP BY "teamId"
    ),
    acs_ranked AS (SELECT "teamId", PERCENT_RANK() OVER (ORDER BY acs) AS pct FROM team_acs),
    cons_ranked AS (SELECT "teamId", PERCENT_RANK() OVER (ORDER BY diff_stdev DESC) AS pct FROM team_consistency),
    atk_ranked AS (
      SELECT "teamId", PERCENT_RANK() OVER (ORDER BY atk_wins::float8 / NULLIF(atk_rounds, 0)) AS pct
      FROM team_rates WHERE atk_rounds >= 20
    ),
    def_ranked AS (
      SELECT "teamId", PERCENT_RANK() OVER (ORDER BY def_wins::float8 / NULLIF(def_rounds, 0)) AS pct
      FROM team_rates WHERE def_rounds >= 20
    ),
    pistol_ranked AS (
      SELECT "teamId", PERCENT_RANK() OVER (ORDER BY pistol_wins::float8 / NULLIF(pistol_rounds, 0)) AS pct
      FROM team_rates WHERE pistol_rounds >= 10
    )
    SELECT
      ar.pct AS "atkPct", dr.pct AS "defPct", pr.pct AS "pistolPct", acr.pct AS "acsPct", cr.pct AS "consistencyPct"
    FROM teams t
    LEFT JOIN atk_ranked ar ON ar."teamId" = t.id
    LEFT JOIN def_ranked dr ON dr."teamId" = t.id
    LEFT JOIN pistol_ranked pr ON pr."teamId" = t.id
    LEFT JOIN acs_ranked acr ON acr."teamId" = t.id
    LEFT JOIN cons_ranked cr ON cr."teamId" = t.id
    WHERE t.id = ${id}
  `;

  return row ?? {};
}

async function getTeamAgg(id: number): Promise<TeamAgg> {
  // `rounds.side` records the *winning* team's side that round, not a
  // fixed team's side (verified against real data — it doesn't flip
  // cleanly at round 13, it tracks whoever won). So team X's own side
  // that round = side as-is when X won, or the opposite side when X
  // lost. Both attack/defense participation and win counts derive from
  // that resolved side, not from `side` directly.
  const [row] = await prisma.$queryRaw<
    {
      maps: bigint;
      wins: bigint;
      attackRounds: bigint;
      attackWins: bigint;
      defenseRounds: bigint;
      defenseWins: bigint;
      pistolRounds: bigint;
      pistolWins: bigint;
      roundDiff: bigint;
      acs: number | null;
      perfMaps: bigint;
    }[]
  >`
    WITH team_matches AS (
      SELECT m.id AS "matchId", (CASE WHEN m."team0Id" = ${id} THEN 0 ELSE 1 END) AS "teamIdx"
      FROM matches m
      WHERE m."team0Id" = ${id} OR m."team1Id" = ${id}
    ),
    round_data AS (
      SELECT r."winnerTeam" = tm."teamIdx" AS won,
        (CASE WHEN r."winnerTeam" = tm."teamIdx" THEN r.side
              ELSE (CASE WHEN r.side = 'attack' THEN 'defense' ELSE 'attack' END) END) AS team_side,
        r."roundNum"
      FROM rounds r
      JOIN team_matches tm ON r."matchId" = tm."matchId"
    ),
    map_data AS (
      SELECT mp."matchId", mp."gameId",
        (CASE WHEN tm."teamIdx" = 0 THEN mp."score0" > mp."score1" ELSE mp."score1" > mp."score0" END) AS won,
        (CASE WHEN tm."teamIdx" = 0 THEN mp."score0" - mp."score1" ELSE mp."score1" - mp."score0" END) AS diff
      FROM maps mp
      JOIN team_matches tm ON mp."matchId" = tm."matchId"
      WHERE mp."score0" IS NOT NULL AND mp."score1" IS NOT NULL
    )
    SELECT
      (SELECT COUNT(*) FROM map_data)::bigint AS maps,
      (SELECT COUNT(*) FILTER (WHERE won) FROM map_data)::bigint AS wins,
      (SELECT COUNT(*) FILTER (WHERE team_side = 'attack') FROM round_data)::bigint AS "attackRounds",
      (SELECT COUNT(*) FILTER (WHERE team_side = 'attack' AND won) FROM round_data)::bigint AS "attackWins",
      (SELECT COUNT(*) FILTER (WHERE team_side = 'defense') FROM round_data)::bigint AS "defenseRounds",
      (SELECT COUNT(*) FILTER (WHERE team_side = 'defense' AND won) FROM round_data)::bigint AS "defenseWins",
      (SELECT COUNT(*) FILTER (WHERE "roundNum" IN (1, 13)) FROM round_data)::bigint AS "pistolRounds",
      (SELECT COUNT(*) FILTER (WHERE "roundNum" IN (1, 13) AND won) FROM round_data)::bigint AS "pistolWins",
      (SELECT COALESCE(SUM(diff), 0) FROM map_data)::bigint AS "roundDiff",
      (SELECT AVG(pm."acsAll"::float8) FROM player_map pm JOIN maps mp2 ON pm."matchId" = mp2."matchId" AND pm."gameId" = mp2."gameId" WHERE pm."teamId" = ${id} AND mp2."performanceAvailable") AS acs,
      (SELECT COUNT(*) FROM player_map pm JOIN maps mp2 ON pm."matchId" = mp2."matchId" AND pm."gameId" = mp2."gameId" WHERE pm."teamId" = ${id} AND mp2."performanceAvailable")::bigint AS "perfMaps"
  `;

  // Postgres counts come back as bigint; only the two averages stay as-is.
  return {
    maps: Number(row.maps),
    wins: Number(row.wins),
    attackRounds: Number(row.attackRounds),
    attackWins: Number(row.attackWins),
    defenseRounds: Number(row.defenseRounds),
    defenseWins: Number(row.defenseWins),
    pistolRounds: Number(row.pistolRounds),
    pistolWins: Number(row.pistolWins),
    roundDiff: Number(row.roundDiff),
    perfMaps: Number(row.perfMaps),
    acs: row.acs,
  };
}

export async function getTeamCard(id: number) {
  const team = await prisma.team.findUnique({ where: { id } });
  if (!team) return null;

  const [pct, agg] = await Promise.all([getRadarPercentiles(id), getTeamAgg(id)]);

  const radar = [
    toRadarMetric("Attack", pct.atkPct),
    toRadarMetric("Defense", pct.defPct),
    toRadarMetric("Pistols", pct.pistolPct),
    toRadarMetric("Firepower", pct.acsPct),
    toRadarMetric("Consistency", pct.consistencyPct),
  ];
  /** A 0-1 win rate, unavailable if nothing was played. */
  const rate = (wins: number, total: number) => gated(total > 0 ? wins / total : null, total > 0);

  return {
    id: team.id,
    name: team.name,
    country: team.country,
    maps: agg.maps,
    stats: {
      mapWinRate: rate(agg.wins, agg.maps),
      attackWinRate: rate(agg.attackWins, agg.attackRounds),
      defenseWinRate: rate(agg.defenseWins, agg.defenseRounds),
      pistolWinRate: rate(agg.pistolWins, agg.pistolRounds),
      roundDiff: agg.roundDiff,
    },
    radar,
  };
}

export type TeamCard = NonNullable<Awaited<ReturnType<typeof getTeamCard>>>;
