import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { handleApiRoute } from "@/lib/api-response";
import { paginationSchema, yearSchema, regionSchema, sortDirSchema, parseParams, ValidationError } from "@/lib/validation";
import { regionFilterSql, yearFilterSql } from "@/lib/sql-filters";

const viewSchema = z.enum(["totals", "per_map", "per_series", "per_round"]).default("totals");
const statsetSchema = z.enum(["standard", "multi_clutch", "advanced"]).default("standard");

const querySchema = paginationSchema.extend({
  view: viewSchema,
  statset: statsetSchema,
  minMaps: z.coerce.number().int().min(0).default(0),
  sortBy: z.string().default("maps"),
  sortDir: sortDirSchema,
  year: yearSchema,
  region: regionSchema,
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
};

export async function GET(req: NextRequest) {
  return handleApiRoute(async () => {
    const q = parseParams(querySchema, req.nextUrl.searchParams);
    const sortColumn = SORTABLE_COLUMNS[q.sortBy];
    if (!sortColumn) {
      throw new ValidationError(
        `sortBy must be one of: ${Object.keys(SORTABLE_COLUMNS).join(", ")}`,
      );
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
    const orderDir = q.sortDir === "asc" ? Prisma.raw("ASC") : Prisma.raw("DESC");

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
    // The whole aggregate SELECT is wrapped as a CTE so the outer ORDER BY
    // can divide an output alias by another output alias (e.g. kills /
    // series for "Per Series" sort) — Postgres only resolves an output
    // alias standing alone in ORDER BY, not one embedded in an expression
    // against the same SELECT it's defined in; wrapping it as a subquery
    // makes those aliases plain columns of an already-materialized rowset,
    // which ORDER BY expressions can reference freely.
    const rows = await prisma.$queryRaw<StatsRow[]>`
      WITH op_by_map AS (
        SELECT "matchId", "gameId", "rowPlayerId" AS "playerId", SUM("opKills") AS op_kills
        FROM kill_matrix
        GROUP BY "matchId", "gameId", "rowPlayerId"
        UNION ALL
        SELECT "matchId", "gameId", "colPlayerId" AS "playerId", SUM("opDeaths") AS op_kills
        FROM kill_matrix
        GROUP BY "matchId", "gameId", "colPlayerId"
      ),
      player_stats AS (
      SELECT
        p.id, p.handle, p.country,
        p."currentGlickoRating", p."currentGlickoRD",
        COUNT(*)::bigint AS maps,
        COUNT(DISTINCT pm."matchId")::bigint AS series,
        COALESCE(SUM(mp."score0" + mp."score1"), 0)::bigint AS rounds,
        COALESCE(SUM(pm."killsAll"), 0)::bigint AS kills,
        COALESCE(SUM(pm."deathsAll"), 0)::bigint AS deaths,
        COALESCE(SUM(pm."assistsAll"), 0)::bigint AS assists,
        COUNT(*) FILTER (WHERE mp."performanceAvailable")::bigint AS "perfMaps",
        AVG(pm."acsAll"::float8) FILTER (WHERE mp."performanceAvailable") AS acs,
        AVG(pm."adrAll"::float8) FILTER (WHERE mp."performanceAvailable") AS adr,
        AVG(pm."kastAll"::float8) FILTER (WHERE mp."performanceAvailable") AS kast,
        AVG(pm."ratingAll") FILTER (WHERE mp."performanceAvailable") AS rating,
        AVG(pm."hsPctAll"::float8) FILTER (WHERE mp."performanceAvailable") AS "hsPct",
        AVG(pm."mprAll") FILTER (WHERE mp."performanceAvailable") AS mpr,
        SUM(pm."fkAll") FILTER (WHERE mp."performanceAvailable")::bigint AS fk,
        SUM(pm."fdAll") FILTER (WHERE mp."performanceAvailable")::bigint AS fd,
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
      WHERE 1=1 ${yearFilter} ${regionFilter}
      GROUP BY p.id, p.handle, p.country
      HAVING COUNT(*) >= ${q.minMaps}
      )
      SELECT * FROM player_stats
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
    const countable = (raw: number | bigint | null, divisor: number, available = true) => {
      if (!available || raw === null) return { value: null, available: false };
      return { value: Number(raw) / divisor, available: true };
    };
    const rateGated = (value: number | null, mapsCounted: number, mapsTotal: number) => ({
      value: mapsCounted > 0 ? value : null,
      available: mapsCounted > 0,
      mapsCounted,
      mapsTotal,
    });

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
      };

      const standard = {
        fk: countable(r.fk, divisor, perfMaps > 0),
        fd: countable(r.fd, divisor, perfMaps > 0),
        op: countable(r.op, divisor, perfMaps > 0),
        acs: rateGated(r.acs, perfMaps, maps),
        adr: rateGated(r.adr, perfMaps, maps),
        kast: rateGated(r.kast, perfMaps, maps),
        rating: rateGated(r.rating, perfMaps, maps),
        hsPct: rateGated(r.hsPct, perfMaps, maps),
      };

      const multiClutch = {
        twoK: countable(r.twoK, divisor, perfMaps > 0),
        threeK: countable(r.threeK, divisor, perfMaps > 0),
        fourK: countable(r.fourK, divisor, perfMaps > 0),
        fiveK: countable(r.fiveK, divisor, perfMaps > 0),
        clutch1v1: countable(r.clutch1v1, divisor, perfMaps > 0),
        clutch1v2: countable(r.clutch1v2, divisor, perfMaps > 0),
        clutch1v3: countable(r.clutch1v3, divisor, perfMaps > 0),
        clutch1v4: countable(r.clutch1v4, divisor, perfMaps > 0),
        clutch1v5: countable(r.clutch1v5, divisor, perfMaps > 0),
      };

      const advanced = {
        econ: rateGated(r.econ, econMaps, maps),
        mpr: rateGated(r.mpr, perfMaps, maps),
        glicko: {
          rating: r.currentGlickoRating,
          rd: r.currentGlickoRD,
          available: r.currentGlickoRating !== null,
        },
      };

      if (q.statset === "standard") return { ...base, ...standard };
      if (q.statset === "multi_clutch") return { ...base, ...multiClutch };
      return { ...base, ...standard, ...advanced };
    });

    return NextResponse.json({
      players,
      view: q.view,
      statset: q.statset,
      pagination: { page: q.page, pageSize: q.pageSize },
    });
  });
}
