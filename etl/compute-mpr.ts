/**
 * Layer 1: Match Performance Rating (MPR).
 *
 * Weighted composite of dataset-wide z-scores for ACS, ADR, KAST, K/D
 * differential, and a difficulty-weighted clutch score, rescaled onto a
 * ~1.0-centered scale (matching the source's own `ratingAll` convention).
 * See PLANNING.md and the approved plan for the exact formula and the
 * reasoning behind each choice — this file is the implementation, not
 * where those decisions are re-litigated.
 *
 * Computed independently for the `all`/`atk`/`def` variants of every input
 * column. A side's MPR is left NULL whenever any of its core inputs
 * (ACS/ADR/KAST/kills/deaths for that side) are NULL — there's nothing to
 * fall back to without those, so "no clutch data" and "no performance data
 * at all" collapse to the same NULL rather than two different behaviors.
 * Clutch counts are NULL-coalesced to 0 (confirmed during data inspection:
 * null there means "zero of that type that map", not "missing").
 *
 * Idempotent: a pure UPDATE ... SET keyed off the same conditions each
 * run, safe to re-run after an ETL refresh.
 *
 * Eligibility is gated on `maps.performanceAvailable = true` explicitly —
 * NOT merely "are the columns non-null". A first pass of this script used
 * raw non-null checks alone and pulled in 4,920 extra player_map rows
 * where the map's `performanceAvailable` flag is `false` but the row
 * happens to have fully populated ACS/ADR/KAST/kills/deaths anyway (the
 * same "leaky flag" quirk documented in PLANNING.md §4 point 6). Using
 * those would make MPR available for maps the rest of the app treats as
 * having no performance data at all — an inconsistency with the flag
 * being the canonical gate everywhere else. So the flag wins even when
 * stray real numbers exist underneath it.
 */

import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const WEIGHTS = { acs: 0.35, adr: 0.2, kast: 0.2, kd: 0.15, clutch: 0.1 };
const SCALE = 0.25;
const CENTER = 1.0;

const CLUTCH_SQL = `(
  COALESCE("clutch1v1", 0) * 1
  + COALESCE("clutch1v2", 0) * 1.5
  + COALESCE("clutch1v3", 0) * 2
  + COALESCE("clutch1v4", 0) * 2.5
  + COALESCE("clutch1v5", 0) * 3
)`;

type Side = "All" | "Atk" | "Def";

type Stats = {
  acsMean: number;
  acsStd: number;
  adrMean: number;
  adrStd: number;
  kastMean: number;
  kastStd: number;
  kdMean: number;
  kdStd: number;
  clutchMean: number;
  clutchStd: number;
  n: number;
};

// Table alias "pm" is assumed for player_map in every query these clauses
// are used in. Gates on the map's performanceAvailable flag first (the
// canonical gate — see header comment), then the core columns as a
// defensive second check (catches the separate ~120-row edge case where
// the flag is true but the row is still null).
function coreNotNullClause(side: Side): string {
  return `m."performanceAvailable" = true AND pm."acs${side}" IS NOT NULL AND pm."adr${side}" IS NOT NULL AND pm."kast${side}" IS NOT NULL AND pm."kills${side}" IS NOT NULL AND pm."deaths${side}" IS NOT NULL`;
}

const MAPS_JOIN = `JOIN maps m ON pm."matchId" = m."matchId" AND pm."gameId" = m."gameId"`;

async function computeStats(prisma: PrismaClient, side: Side): Promise<Stats> {
  const where = coreNotNullClause(side);
  const sql = `
    SELECT
      AVG(pm."acs${side}"::float8) AS "acsMean",
      STDDEV_SAMP(pm."acs${side}"::float8) AS "acsStd",
      AVG(pm."adr${side}"::float8) AS "adrMean",
      STDDEV_SAMP(pm."adr${side}"::float8) AS "adrStd",
      AVG(pm."kast${side}"::float8) AS "kastMean",
      STDDEV_SAMP(pm."kast${side}"::float8) AS "kastStd",
      AVG((pm."kills${side}" - pm."deaths${side}")::float8) AS "kdMean",
      STDDEV_SAMP((pm."kills${side}" - pm."deaths${side}")::float8) AS "kdStd",
      AVG(${CLUTCH_SQL}::float8) AS "clutchMean",
      STDDEV_SAMP(${CLUTCH_SQL}::float8) AS "clutchStd",
      COUNT(*)::int AS "n"
    FROM player_map pm
    ${MAPS_JOIN}
    WHERE ${where}
  `;
  const rows = await prisma.$queryRawUnsafe<Stats[]>(sql);
  return rows[0];
}

function updateSql(side: Side, s: Stats): string {
  const where = coreNotNullClause(side);
  return `
    UPDATE player_map pm
    SET "mpr${side}" = ${CENTER} + ${SCALE} * (
        ${WEIGHTS.acs} * ((pm."acs${side}" - ${s.acsMean}) / NULLIF(${s.acsStd}, 0))
      + ${WEIGHTS.adr} * ((pm."adr${side}" - ${s.adrMean}) / NULLIF(${s.adrStd}, 0))
      + ${WEIGHTS.kast} * ((pm."kast${side}" - ${s.kastMean}) / NULLIF(${s.kastStd}, 0))
      + ${WEIGHTS.kd} * (((pm."kills${side}" - pm."deaths${side}") - ${s.kdMean}) / NULLIF(${s.kdStd}, 0))
      + ${WEIGHTS.clutch} * ((${CLUTCH_SQL} - ${s.clutchMean}) / NULLIF(${s.clutchStd}, 0))
    ),
    "mprComputedAt" = now()
    FROM maps m
    WHERE pm."matchId" = m."matchId" AND pm."gameId" = m."gameId" AND ${where}
  `;
}

async function main() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter });

  try {
    console.log("=== Match Performance Rating (Layer 1) ===\n");

    // Reset first so re-running this script (without an intervening ETL
    // truncate) can't leave stale values on rows that no longer qualify —
    // makes this script idempotent on its own, not dependent on run order.
    await prisma.$executeRawUnsafe(
      `UPDATE player_map SET "mprAll" = NULL, "mprAtk" = NULL, "mprDef" = NULL, "mprComputedAt" = NULL`,
    );

    for (const side of ["All", "Atk", "Def"] as Side[]) {
      const stats = await computeStats(prisma, side);
      console.log(
        `[${side}] population n=${stats.n}  acs(${stats.acsMean.toFixed(1)}±${stats.acsStd.toFixed(1)})  adr(${stats.adrMean.toFixed(1)}±${stats.adrStd.toFixed(1)})  kast(${stats.kastMean.toFixed(1)}±${stats.kastStd.toFixed(1)})  kd(${stats.kdMean.toFixed(2)}±${stats.kdStd.toFixed(2)})  clutch(${stats.clutchMean.toFixed(3)}±${stats.clutchStd.toFixed(3)})`,
      );
      const result = await prisma.$executeRawUnsafe(updateSql(side, stats));
      console.log(`  -> mpr${side} updated on ${result} rows`);
    }

    const nullCount = await prisma.$queryRawUnsafe<{ n: bigint }[]>(`
      SELECT COUNT(*)::bigint AS n FROM player_map WHERE "mprAll" IS NULL
    `);
    console.log(`\nmprAll left NULL on ${nullCount[0].n} rows (no performance data / edge-case gap).`);

    console.log("\n=== Sanity check: top 10 rated single-map performances (mprAll) ===");
    const top10 = await prisma.$queryRawUnsafe<
      {
        handle: string;
        mapName: string | null;
        matchId: string;
        event: string | null;
        mprAll: number;
        acsAll: number;
        adrAll: number;
        kastAll: number;
      }[]
    >(`
      SELECT p.handle, mp."mapName", pm."matchId", m.event, pm."mprAll",
             pm."acsAll", pm."adrAll", pm."kastAll"
      FROM player_map pm
      JOIN players p ON pm."playerId" = p.id
      JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
      JOIN matches m ON pm."matchId" = m.id
      WHERE pm."mprAll" IS NOT NULL
      ORDER BY pm."mprAll" DESC
      LIMIT 10
    `);
    for (const [i, row] of top10.entries()) {
      console.log(
        `${(i + 1).toString().padStart(2)}. ${row.handle.padEnd(16)} ${row.mprAll.toFixed(3)}  (ACS ${row.acsAll} / ADR ${row.adrAll} / KAST ${row.kastAll}%)  ${row.mapName ?? "?"} — ${row.event ?? "?"}`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("MPR computation failed:", err);
  process.exitCode = 1;
});
