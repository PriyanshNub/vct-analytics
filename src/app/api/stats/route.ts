import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { handleApiRoute } from "@/lib/api-response";
import { paginationSchema, yearSchema, regionSchema, sortDirSchema, parseParams, ValidationError } from "@/lib/validation";
import { regionFilterSql, yearFilterSql } from "@/lib/sql-filters";
import { AGENT_ROLES } from "@/lib/agent-roles";

const viewSchema = z.enum(["totals", "per_map", "per_series", "per_round"]).default("totals");
const statsetSchema = z.enum(["standard", "multi_clutch", "advanced"]).default("standard");
const showSchema = z.enum(["players", "teams"]).default("players");
const sideSchema = z.enum(["both", "atk", "def"]).default("both");
const roleSchema = z.enum(["Duelist", "Initiator", "Controller", "Sentinel"]).optional();

const AGENTS = Object.keys(AGENT_ROLES);
const ROLE_TO_AGENTS: Record<string, string[]> = { Duelist: [], Initiator: [], Controller: [], Sentinel: [] };
for (const [agent, role] of Object.entries(AGENT_ROLES)) ROLE_TO_AGENTS[role].push(agent);

const querySchema = paginationSchema.extend({
  view: viewSchema,
  statset: statsetSchema,
  show: showSchema,
  minMaps: z.coerce.number().int().min(0).default(0),
  sortBy: z.string().default("glickoRating"),
  sortDir: sortDirSchema,
  year: yearSchema,
  region: regionSchema,
  role: roleSchema,
  agent: z.enum(AGENTS as [string, ...string[]]).optional(),
  side: sideSchema,
  active: z.coerce.boolean().default(false),
});

// Column allowlist (query alias -> SQL column), validated before any
// interpolation. Never build ORDER BY from a raw client string. Values
// must match this query's actual output aliases exactly — several of
// these are camelCase and therefore need quoting (Postgres folds an
// unquoted identifier to lowercase, so an unquoted "hs_pct"/"two_k"
// etc. doesn't resolve to the real "hsPct"/"twoK" alias and 500s).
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

// Countable stats (as opposed to rate stats like ACS/KAST/Rating, which
// stay map-weighted averages regardless of view — see the comment by
// `divisorFor` below) are divided by maps/series/rounds when the view
// isn't "totals". Sorting has to divide too, or "Per Series" sorted by
// kills just re-shows the Totals order with different numbers in the
// column — the SQL LIMIT/OFFSET happens before the JS-side division, so
// the ORDER BY itself must apply the same divisor.
const COUNTABLE_SORT_COLUMNS = new Set([
  "kills", "deaths", "assists", "fk", "fd", "op",
  "twoK", "threeK", "fourK", "fiveK",
  "clutch1v1", "clutch1v2", "clutch1v3", "clutch1v4", "clutch1v5",
]);

// OP, Econ, MPR, the multi-kill counts, and the clutch counts have no
// Attack/Defense breakdown anywhere in the source (kill_matrix for OP, or
// simply never split by side elsewhere) — every one of them is fed through
// `countableSided`/`rateGatedSided` below rather than the plain
// `countable`/`rateGated`, so a side filter gates them unavailable instead
// of silently showing a side-blind total under a side-specific label.

type Side = "both" | "atk" | "def";
const sideSuffix = (side: Side) => (side === "atk" ? "Atk" : side === "def" ? "Def" : "All");

/** `pm."<base><suffix>"` for the stats that have Atk/Def/All variants in
 *  PlayerMapStat — the only per-side-aware source columns. */
function sideCols(side: Side) {
  const s = sideSuffix(side);
  return {
    rating: Prisma.raw(`pm."rating${s}"`),
    acs: Prisma.raw(`pm."acs${s}"`),
    adr: Prisma.raw(`pm."adr${s}"`),
    kills: Prisma.raw(`pm."kills${s}"`),
    deaths: Prisma.raw(`pm."deaths${s}"`),
    assists: Prisma.raw(`pm."assists${s}"`),
    fk: Prisma.raw(`pm."fk${s}"`),
    fd: Prisma.raw(`pm."fd${s}"`),
    kast: Prisma.raw(`pm."kast${s}"`),
    hsPct: Prisma.raw(`pm."hsPct${s}"`),
  };
}

function roleAgentFilterSql(role: string | undefined, agent: string | undefined): Prisma.Sql {
  if (agent) return Prisma.sql`AND pm.agents[1] = ${agent}`;
  if (role) return Prisma.sql`AND pm.agents[1] = ANY(${ROLE_TO_AGENTS[role]})`;
  return Prisma.empty;
}

const activeFilterSql = (active: boolean): Prisma.Sql =>
  active ? Prisma.sql`AND MAX(m."utcTimestamp") >= CURRENT_DATE - INTERVAL '12 months'` : Prisma.empty;

type StatsRow = {
  id: number;
  handle: string;
  country: string | null;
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
  currentGlickoRating: number | null;
  currentGlickoRD: number | null;
  totalCount: bigint;
};

export async function GET(req: NextRequest) {
  return handleApiRoute(async () => {
    const q = parseParams(querySchema, req.nextUrl.searchParams);
    const sortColumn = SORTABLE_COLUMNS[q.sortBy];
    if (!sortColumn) {
      throw new ValidationError(`sortBy must be one of: ${Object.keys(SORTABLE_COLUMNS).join(", ")}`);
    }
    if (q.show === "teams" && q.sortBy === "glickoRating") {
      throw new ValidationError("glickoRating isn't sortable for teams — Glicko is a player-only rating");
    }
    const offset = (q.page - 1) * q.pageSize;

    const divisorColumn =
      q.view === "per_map" ? "maps" : q.view === "per_series" ? "series" : q.view === "per_round" ? "rounds" : null;
    const orderExpr =
      divisorColumn && COUNTABLE_SORT_COLUMNS.has(q.sortBy)
        ? Prisma.raw(`(${sortColumn}::float8 / NULLIF(${divisorColumn}, 0))`)
        : Prisma.raw(sortColumn);

    const yearFilter = yearFilterSql(q.year);
    const regionFilter = regionFilterSql(q.region);
    const roleAgentFilter = roleAgentFilterSql(q.role, q.agent);
    const activeFilter = activeFilterSql(q.active);
    const orderDir = q.sortDir === "asc" ? Prisma.raw("ASC") : Prisma.raw("DESC");
    const cols = sideCols(q.side);

    // Operator kills live in kill_matrix, not player_map. kill_matrix
    // stores exactly one row per (rowPlayer, colPlayer) pair per map, not
    // two — "opKills" is rowPlayer's op kills on colPlayer, and
    // "opDeaths" in that same row is colPlayer's op kills on rowPlayer
    // (the reciprocal direction, encoded in the same row rather than a
    // separate one). A player is rowPlayer for every row on a map, or
    // colPlayer for every row, never both — so their op kills that map
    // come from opKills when they're the row side, or opDeaths when
    // they're the col side. Missing this cost roughly half their true OP
    // total in an earlier version of this query (caught by comparing
    // against the reference site's displayed value for a real player).
    // kill_matrix has no Attack/Defense split at all, so OP is only ever
    // meaningful with side="both" — see NO_SIDE_BREAKDOWN.
    const opCte = Prisma.sql`
      WITH op_by_map AS (
        SELECT "matchId", "gameId", "rowPlayerId" AS "playerId", SUM("opKills") AS op_kills
        FROM kill_matrix
        GROUP BY "matchId", "gameId", "rowPlayerId"
        UNION ALL
        SELECT "matchId", "gameId", "colPlayerId" AS "playerId", SUM("opDeaths") AS op_kills
        FROM kill_matrix
        GROUP BY "matchId", "gameId", "colPlayerId"
      )
    `;

    // The whole aggregate SELECT is wrapped as a CTE so the outer ORDER BY
    // can divide an output alias by another output alias (e.g. kills /
    // series for "Per Series" sort) — Postgres only resolves an output
    // alias standing alone in ORDER BY, not one embedded in an expression
    // against the same SELECT it's defined in; wrapping it as a subquery
    // makes those aliases plain columns of an already-materialized rowset,
    // which ORDER BY expressions can reference freely.
    const rows =
      q.show === "players"
        ? await prisma.$queryRaw<StatsRow[]>`
      ${opCte},
      player_stats AS (
      SELECT
        p.id, p.handle, p.country,
        p."currentGlickoRating", p."currentGlickoRD",
        COUNT(*)::bigint AS maps,
        COUNT(DISTINCT pm."matchId")::bigint AS series,
        COALESCE(SUM(mp."score0" + mp."score1"), 0)::bigint AS rounds,
        COALESCE(SUM(${cols.kills}), 0)::bigint AS kills,
        COALESCE(SUM(${cols.deaths}), 0)::bigint AS deaths,
        COALESCE(SUM(${cols.assists}), 0)::bigint AS assists,
        COUNT(*) FILTER (WHERE mp."performanceAvailable")::bigint AS "perfMaps",
        AVG(${cols.acs}::float8) FILTER (WHERE mp."performanceAvailable") AS acs,
        AVG(${cols.adr}::float8) FILTER (WHERE mp."performanceAvailable") AS adr,
        AVG(${cols.kast}::float8) FILTER (WHERE mp."performanceAvailable") AS kast,
        AVG(${cols.rating}) FILTER (WHERE mp."performanceAvailable") AS rating,
        AVG(${cols.hsPct}::float8) FILTER (WHERE mp."performanceAvailable") AS "hsPct",
        AVG(pm."mprAll") FILTER (WHERE mp."performanceAvailable") AS mpr,
        SUM(${cols.fk}) FILTER (WHERE mp."performanceAvailable")::bigint AS fk,
        SUM(${cols.fd}) FILTER (WHERE mp."performanceAvailable")::bigint AS fd,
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
      FROM players p
      JOIN player_map pm ON pm."playerId" = p.id
      JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
      JOIN matches m ON pm."matchId" = m.id
      LEFT JOIN op_by_map op ON op."matchId" = pm."matchId" AND op."gameId" = pm."gameId" AND op."playerId" = pm."playerId"
      WHERE 1=1 ${yearFilter} ${regionFilter} ${roleAgentFilter}
      GROUP BY p.id, p.handle, p.country
      HAVING COUNT(*) >= ${q.minMaps} ${activeFilter}
      )
      SELECT *, COUNT(*) OVER()::bigint AS "totalCount" FROM player_stats
      ORDER BY ${orderExpr} ${orderDir} NULLS LAST
      LIMIT ${q.pageSize} OFFSET ${offset}
    `
        : await prisma.$queryRaw<StatsRow[]>`
      ${opCte},
      -- Team "maps/series/rounds" are counted at the team-map grain (one
      -- row per team per map played), not COUNT(*) over player_map — a
      -- 5-player roster contributes up to 5 player_map rows per map, and
      -- naively counting those would overcount team maps 5x. See
      -- getTeamsIndex (src/lib/queries/teams.ts) for the same pattern.
      team_maps AS (
        SELECT DISTINCT pm."teamId", pm."matchId", pm."gameId", mp."score0", mp."score1"
        FROM player_map pm
        JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
        JOIN matches m ON pm."matchId" = m.id
        WHERE pm."teamId" IS NOT NULL ${yearFilter} ${regionFilter} ${roleAgentFilter}
      ),
      team_grain AS (
        SELECT "teamId",
          COUNT(*)::bigint AS maps,
          COUNT(DISTINCT "matchId")::bigint AS series,
          COALESCE(SUM("score0" + "score1"), 0)::bigint AS rounds
        FROM team_maps
        GROUP BY "teamId"
      ),
      team_stats AS (
      SELECT
        t.id, t.name AS handle, NULL::text AS country,
        NULL::float8 AS "currentGlickoRating", NULL::float8 AS "currentGlickoRD",
        tg.maps, tg.series, tg.rounds,
        COALESCE(SUM(${cols.kills}), 0)::bigint AS kills,
        COALESCE(SUM(${cols.deaths}), 0)::bigint AS deaths,
        COALESCE(SUM(${cols.assists}), 0)::bigint AS assists,
        COUNT(*) FILTER (WHERE mp."performanceAvailable")::bigint AS "perfMaps",
        -- Team-level rate stats are the average of the roster's individual
        -- per-map performances (average ACS across every player-map that
        -- contributed to this team, averaged again across maps) — this
        -- project's chosen definition, documented like every other
        -- reverse-engineered metric here, since the reference site shows
        -- only the result, not its formula.
        AVG(${cols.acs}::float8) FILTER (WHERE mp."performanceAvailable") AS acs,
        AVG(${cols.adr}::float8) FILTER (WHERE mp."performanceAvailable") AS adr,
        AVG(${cols.kast}::float8) FILTER (WHERE mp."performanceAvailable") AS kast,
        AVG(${cols.rating}) FILTER (WHERE mp."performanceAvailable") AS rating,
        AVG(${cols.hsPct}::float8) FILTER (WHERE mp."performanceAvailable") AS "hsPct",
        AVG(pm."mprAll") FILTER (WHERE mp."performanceAvailable") AS mpr,
        SUM(${cols.fk}) FILTER (WHERE mp."performanceAvailable")::bigint AS fk,
        SUM(${cols.fd}) FILTER (WHERE mp."performanceAvailable")::bigint AS fd,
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
      FROM teams t
      JOIN team_grain tg ON tg."teamId" = t.id
      JOIN player_map pm ON pm."teamId" = t.id
      JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
      JOIN matches m ON pm."matchId" = m.id
      LEFT JOIN op_by_map op ON op."matchId" = pm."matchId" AND op."gameId" = pm."gameId" AND op."playerId" = pm."playerId"
      WHERE 1=1 ${yearFilter} ${regionFilter} ${roleAgentFilter}
      GROUP BY t.id, t.name, tg.maps, tg.series, tg.rounds
      HAVING tg.maps >= ${q.minMaps} ${activeFilter}
      )
      SELECT *, COUNT(*) OVER()::bigint AS "totalCount" FROM team_stats
      ORDER BY ${orderExpr} ${orderDir} NULLS LAST
      LIMIT ${q.pageSize} OFFSET ${offset}
    `;

    // View divides countable stats by maps/series/rounds; rate stats
    // (ACS/ADR/KAST/HS%/rating/MPR) stay map-weighted averages regardless
    // of view — "ACS per round" isn't a distinct meaningful stat the way
    // "kills per round" is. See API.md for the full rationale.
    const divisorFor = (r: StatsRow): number => {
      switch (q.view) {
        case "per_map":
          return Number(r.maps) || 1;
        case "per_series":
          return Number(r.series) || 1;
        case "per_round":
          return Number(r.rounds) || 1;
        default:
          return 1;
      }
    };
    const noSide = q.side !== "both";
    const countable = (raw: number | bigint | null, divisor: number, available = true) => {
      if (!available || raw === null) return { value: null, available: false };
      return { value: Number(raw) / divisor, available: true };
    };
    // Same as `countable`, but forced unavailable when a side filter is
    // active and this stat has no Attack/Defense breakdown in the source
    // (see NO_SIDE_BREAKDOWN) — never show a side-blind total under a
    // side-specific column.
    const countableSided = (raw: number | bigint | null, divisor: number, available = true) =>
      countable(raw, divisor, available && !noSide);
    const rateGated = (value: number | null, mapsCounted: number, mapsTotal: number) => ({
      value: mapsCounted > 0 ? value : null,
      available: mapsCounted > 0,
      mapsCounted,
      mapsTotal,
    });
    const rateGatedSided = (value: number | null, mapsCounted: number, mapsTotal: number) =>
      noSide ? { value: null, available: false, mapsCounted, mapsTotal } : rateGated(value, mapsCounted, mapsTotal);

    const players = rows.map((r) => {
      const divisor = divisorFor(r);
      const maps = Number(r.maps);
      const perfMaps = Number(r.perfMaps);
      const econMaps = Number(r.econMaps);
      const kills = Number(r.kills);
      const deaths = Number(r.deaths);

      const base = {
        id: r.id,
        handle: r.handle,
        country: r.country,
        maps,
        series: Number(r.series),
        rounds: Number(r.rounds),
        kills: countable(kills, divisor),
        deaths: countable(deaths, divisor),
        assists: countable(Number(r.assists), divisor),
        kd: deaths > 0 ? kills / deaths : kills,
        // This project's own Glicko-2 rating — the headline stat, shown
        // next to the name regardless of statset (unlike MPR/Econ, which
        // stay Advanced-only). Player-only; teams never have it.
        glicko: {
          rating: r.currentGlickoRating,
          rd: r.currentGlickoRD,
          available: r.currentGlickoRating !== null,
        },
      };

      const standard = {
        fk: countable(r.fk, divisor, perfMaps > 0),
        fd: countable(r.fd, divisor, perfMaps > 0),
        op: countableSided(r.op, divisor, perfMaps > 0),
        acs: rateGated(r.acs, perfMaps, maps),
        adr: rateGated(r.adr, perfMaps, maps),
        kast: rateGated(r.kast, perfMaps, maps),
        rating: rateGated(r.rating, perfMaps, maps),
        hsPct: rateGated(r.hsPct, perfMaps, maps),
      };

      const multiClutch = {
        twoK: countableSided(r.twoK, divisor, perfMaps > 0),
        threeK: countableSided(r.threeK, divisor, perfMaps > 0),
        fourK: countableSided(r.fourK, divisor, perfMaps > 0),
        fiveK: countableSided(r.fiveK, divisor, perfMaps > 0),
        clutch1v1: countableSided(r.clutch1v1, divisor, perfMaps > 0),
        clutch1v2: countableSided(r.clutch1v2, divisor, perfMaps > 0),
        clutch1v3: countableSided(r.clutch1v3, divisor, perfMaps > 0),
        clutch1v4: countableSided(r.clutch1v4, divisor, perfMaps > 0),
        clutch1v5: countableSided(r.clutch1v5, divisor, perfMaps > 0),
      };

      const advanced = {
        econ: rateGatedSided(r.econ, econMaps, maps),
        mpr: rateGatedSided(r.mpr, perfMaps, maps),
      };

      if (q.statset === "standard") return { ...base, ...standard };
      if (q.statset === "multi_clutch") return { ...base, ...multiClutch };
      return { ...base, ...standard, ...advanced };
    });

    return NextResponse.json({
      players,
      view: q.view,
      statset: q.statset,
      show: q.show,
      pagination: { page: q.page, pageSize: q.pageSize, total: Number(rows[0]?.totalCount ?? 0) },
    });
  });
}
