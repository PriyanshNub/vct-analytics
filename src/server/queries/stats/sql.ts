import { Prisma } from "@/generated/prisma/client";
import { AGENT_ROLES } from "@/lib/agent-roles";
import { prisma } from "@/server/db";
import { activeFilter, JOIN_MAP_AND_MATCH, regionFilter, sortDirection, yearFilter } from "@/server/sql";
import { ValidationError } from "@/server/params";
import type { StatsParams } from "./params";

/** One row per player or team, as Postgres returns it. */
export type StatsRow = {
  id: number;
  handle: string;
  country: string | null;
  currentGlickoRating: number | null;
  currentGlickoRD: number | null;
  maps: bigint;
  series: bigint;
  rounds: bigint;
  kills: bigint;
  deaths: bigint;
  assists: bigint;
  perfMaps: bigint;
  acs: number | null;
  adr: number | null;
  kast: number | null;
  rating: number | null;
  hsPct: number | null;
  mpr: number | null;
  fk: bigint | null;
  fd: bigint | null;
  op: bigint | null;
  twoK: bigint | null;
  threeK: bigint | null;
  fourK: bigint | null;
  fiveK: bigint | null;
  clutch1v1: bigint | null;
  clutch1v2: bigint | null;
  clutch1v3: bigint | null;
  clutch1v4: bigint | null;
  clutch1v5: bigint | null;
  econMaps: bigint;
  econ: number | null;
  totalCount: bigint;
};

// ORDER BY can't be a bound parameter, so sortBy is looked up in this
// allowlist. Raw client text never reaches the SQL. camelCase aliases need
// quotes because Postgres lowercases unquoted identifiers.
const SORTABLE_COLUMNS: Record<string, string> = {
  maps: "maps",
  rounds: "rounds",
  series: "series",
  kills: "kills",
  deaths: "deaths",
  assists: "assists",
  acs: "acs",
  adr: "adr",
  kast: "kast",
  rating: "rating",
  hsPct: '"hsPct"',
  mpr: "mpr",
  fk: "fk",
  fd: "fd",
  op: "op",
  twoK: '"twoK"',
  threeK: '"threeK"',
  fourK: '"fourK"',
  fiveK: '"fiveK"',
  clutch1v1: "clutch1v1",
  clutch1v2: "clutch1v2",
  clutch1v3: "clutch1v3",
  clutch1v4: "clutch1v4",
  clutch1v5: "clutch1v5",
  econ: "econ",
  glickoRating: '"currentGlickoRating"',
};

/** Counting stats that the "per map/series/round" views divide. */
const COUNTABLE = new Set([
  "kills", "deaths", "assists", "fk", "fd", "op",
  "twoK", "threeK", "fourK", "fiveK",
  "clutch1v1", "clutch1v2", "clutch1v3", "clutch1v4", "clutch1v5",
]);

const PER_VIEW_DIVISOR = { totals: null, per_map: "maps", per_series: "series", per_round: "rounds" } as const;

export const divisorColumn = (view: StatsParams["view"]) => PER_VIEW_DIVISOR[view];

/** Sorting must apply the same division as the displayed value, because
 *  LIMIT/OFFSET happen in the database. */
function orderBy({ sortBy, sortDir, view, show }: StatsParams): Prisma.Sql {
  const column = SORTABLE_COLUMNS[sortBy];
  if (!column) {
    throw new ValidationError(`sortBy must be one of: ${Object.keys(SORTABLE_COLUMNS).join(", ")}`);
  }
  if (show === "teams" && sortBy === "glickoRating") {
    throw new ValidationError("glickoRating isn't sortable for teams — Glicko is a player-only rating");
  }

  const divisor = divisorColumn(view);
  const expression = divisor && COUNTABLE.has(sortBy) ? `(${column}::float8 / NULLIF(${divisor}, 0))` : column;
  return Prisma.sql`ORDER BY ${Prisma.raw(expression)} ${sortDirection(sortDir === "asc")} NULLS LAST`;
}

/** Agent filter wins over role filter; a role is just a list of agents. */
function agentFilter({ role, agent }: StatsParams): Prisma.Sql {
  if (agent) return Prisma.sql`AND pm.agents[1] = ${agent}`;
  if (!role) return Prisma.empty;
  const agents = Object.keys(AGENT_ROLES).filter((a) => AGENT_ROLES[a] === role);
  return Prisma.sql`AND pm.agents[1] = ANY(${agents})`;
}

/**
 * The stat columns, shared by the player and team queries. They differ only
 * in what they GROUP BY. For teams a rate stat is the average of the roster's
 * individual per-map values.
 */
function statColumns(side: StatsParams["side"]): Prisma.Sql {
  const suffix = { both: "All", atk: "Atk", def: "Def" }[side];
  /** e.g. pm."killsAtk". Safe to inline: suffix comes from the fixed list above. */
  const col = (name: string) => Prisma.raw(`pm."${name}${suffix}"`);

  return Prisma.sql`
    COALESCE(SUM(${col("kills")}), 0)::bigint AS kills,
    COALESCE(SUM(${col("deaths")}), 0)::bigint AS deaths,
    COALESCE(SUM(${col("assists")}), 0)::bigint AS assists,
    COUNT(*) FILTER (WHERE mp."performanceAvailable")::bigint AS "perfMaps",
    AVG(${col("acs")}::float8) FILTER (WHERE mp."performanceAvailable") AS acs,
    AVG(${col("adr")}::float8) FILTER (WHERE mp."performanceAvailable") AS adr,
    AVG(${col("kast")}::float8) FILTER (WHERE mp."performanceAvailable") AS kast,
    AVG(${col("rating")}) FILTER (WHERE mp."performanceAvailable") AS rating,
    AVG(${col("hsPct")}::float8) FILTER (WHERE mp."performanceAvailable") AS "hsPct",
    AVG(pm."mprAll") FILTER (WHERE mp."performanceAvailable") AS mpr,
    SUM(${col("fk")}) FILTER (WHERE mp."performanceAvailable")::bigint AS fk,
    SUM(${col("fd")}) FILTER (WHERE mp."performanceAvailable")::bigint AS fd,
    SUM(op."op_kills") FILTER (WHERE mp."performanceAvailable")::bigint AS op,
    SUM(pm."twoK") FILTER (WHERE mp."performanceAvailable")::bigint AS "twoK",
    SUM(pm."threeK") FILTER (WHERE mp."performanceAvailable")::bigint AS "threeK",
    SUM(pm."fourK") FILTER (WHERE mp."performanceAvailable")::bigint AS "fourK",
    SUM(pm."fiveK") FILTER (WHERE mp."performanceAvailable")::bigint AS "fiveK",
    SUM(pm."clutch1v1") FILTER (WHERE mp."performanceAvailable")::bigint AS "clutch1v1",
    SUM(pm."clutch1v2") FILTER (WHERE mp."performanceAvailable")::bigint AS "clutch1v2",
    SUM(pm."clutch1v3") FILTER (WHERE mp."performanceAvailable")::bigint AS "clutch1v3",
    SUM(pm."clutch1v4") FILTER (WHERE mp."performanceAvailable")::bigint AS "clutch1v4",
    SUM(pm."clutch1v5") FILTER (WHERE mp."performanceAvailable")::bigint AS "clutch1v5",
    COUNT(*) FILTER (WHERE mp."economyAvailable")::bigint AS "econMaps",
    AVG(pm."econ"::float8) FILTER (WHERE mp."economyAvailable") AS econ
  `;
}

// Operator kills live in kill_matrix, which has one row per player pair:
// the row player's are in "opKills", the column player's in "opDeaths".
// Both halves are needed to get a player's full total.
const OP_BY_MAP = Prisma.sql`
  op_by_map AS (
    SELECT "matchId", "gameId", "rowPlayerId" AS "playerId", SUM("opKills") AS op_kills
    FROM kill_matrix
    GROUP BY "matchId", "gameId", "rowPlayerId"
    UNION ALL
    SELECT "matchId", "gameId", "colPlayerId" AS "playerId", SUM("opDeaths") AS op_kills
    FROM kill_matrix
    GROUP BY "matchId", "gameId", "colPlayerId"
  )
`;

const JOIN_OP = Prisma.sql`
  LEFT JOIN op_by_map op
    ON op."matchId" = pm."matchId" AND op."gameId" = pm."gameId" AND op."playerId" = pm."playerId"
`;

/** WHERE conditions on individual maps. */
function mapFilters(q: StatsParams): Prisma.Sql {
  return Prisma.sql`${yearFilter(q.year)} ${regionFilter(q.region)} ${agentFilter(q)}`;
}

// Both queries wrap the aggregate in a CTE so the outer ORDER BY can use
// expressions over its aliases (kills / series), and COUNT(*) OVER() returns
// the total row count along with the requested page.

function playerStats(q: StatsParams): Prisma.Sql {
  return Prisma.sql`
    WITH ${OP_BY_MAP},
    stats AS (
      SELECT
        p.id, p.handle, p.country,
        p."currentGlickoRating", p."currentGlickoRD",
        COUNT(*)::bigint AS maps,
        COUNT(DISTINCT pm."matchId")::bigint AS series,
        COALESCE(SUM(mp."score0" + mp."score1"), 0)::bigint AS rounds,
        ${statColumns(q.side)}
      FROM players p
      JOIN player_map pm ON pm."playerId" = p.id
      ${JOIN_MAP_AND_MATCH}
      ${JOIN_OP}
      WHERE 1=1 ${mapFilters(q)}
      GROUP BY p.id, p.handle, p.country
      HAVING COUNT(*) >= ${q.minMaps} ${activeFilter(q.active)}
    )
  `;
}

function teamStats(q: StatsParams): Prisma.Sql {
  // team_maps has one row per team per map, so maps/series/rounds are not
  // multiplied by the five players on the roster.
  return Prisma.sql`
    WITH ${OP_BY_MAP},
    team_maps AS (
      SELECT DISTINCT pm."teamId", pm."matchId", pm."gameId", mp."score0", mp."score1"
      FROM player_map pm
      ${JOIN_MAP_AND_MATCH}
      WHERE pm."teamId" IS NOT NULL ${mapFilters(q)}
    ),
    team_grain AS (
      SELECT "teamId",
        COUNT(*)::bigint AS maps,
        COUNT(DISTINCT "matchId")::bigint AS series,
        COALESCE(SUM("score0" + "score1"), 0)::bigint AS rounds
      FROM team_maps
      GROUP BY "teamId"
    ),
    stats AS (
      SELECT
        t.id, t.name AS handle, t.country,
        NULL::float8 AS "currentGlickoRating", NULL::float8 AS "currentGlickoRD",
        tg.maps, tg.series, tg.rounds,
        ${statColumns(q.side)}
      FROM teams t
      JOIN team_grain tg ON tg."teamId" = t.id
      JOIN player_map pm ON pm."teamId" = t.id
      ${JOIN_MAP_AND_MATCH}
      ${JOIN_OP}
      WHERE 1=1 ${mapFilters(q)}
      GROUP BY t.id, t.name, t.country, tg.maps, tg.series, tg.rounds
      HAVING tg.maps >= ${q.minMaps} ${activeFilter(q.active)}
    )
  `;
}

export function queryStats(q: StatsParams): Promise<StatsRow[]> {
  const order = orderBy(q); // validates sortBy before any query runs
  const stats = q.show === "players" ? playerStats(q) : teamStats(q);

  return prisma.$queryRaw<StatsRow[]>`
    ${stats}
    SELECT *, COUNT(*) OVER()::bigint AS "totalCount" FROM stats
    ${order}
    LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}
  `;
}
