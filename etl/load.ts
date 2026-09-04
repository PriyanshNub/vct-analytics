/**
 * DuckDB -> Postgres ETL for vct-analytics.
 *
 * Reads the source `.duckdb` snapshot (read-only, never modified) and loads
 * all 8 tables into Postgres per PLANNING.md's mapping. Safe to re-run from
 * scratch against a freshly redownloaded snapshot with the same tables:
 *
 *  - Player / Team: upserted by natural id (never truncated — GlickoRatingHistory,
 *    built in a later prompt, has a foreign key into these, so they must
 *    survive a re-run even after rating data exists).
 *  - Match / Map / Round / PlayerMapStat / KillMatrixEntry / NotableEvent:
 *    truncated and reloaded fresh each run (nothing outside this ETL's own
 *    mirrored tables references them via FK, so this is safe).
 *  - PlayerTeamStint: derived, recomputed fresh each run.
 *  - mprAll/mprAtk/mprDef and GlickoRatingHistory are untouched — computed
 *    by separate, later jobs.
 */

import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import "dotenv/config";
import { DuckDBConnection, DuckDBInstance } from "@duckdb/node-api";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Prisma } from "../src/generated/prisma/client.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, "..");

function resolveDuckDbPath(): string {
  if (process.env.DUCKDB_PATH) {
    const p = resolve(process.env.DUCKDB_PATH);
    if (!existsSync(p)) throw new Error(`DUCKDB_PATH does not exist: ${p}`);
    return p;
  }
  const candidates = readdirSync(projectRoot).filter(
    (f) => f.startsWith("vct") && f.endsWith(".duckdb"),
  );
  if (candidates.length === 0) {
    throw new Error(
      `No vct*.duckdb file found in ${projectRoot}. Set DUCKDB_PATH explicitly.`,
    );
  }
  if (candidates.length > 1) {
    throw new Error(
      `Multiple vct*.duckdb files found in ${projectRoot}: ${candidates.join(", ")}. Set DUCKDB_PATH explicitly.`,
    );
  }
  return join(projectRoot, candidates[0]);
}

function parseTs(v: unknown): Date | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (!s) return null;
  // DuckDB's Json timestamp form is "YYYY-MM-DD HH:MM:SS[.ffffff]" (no
  // timezone marker). The source stores UTC, so force UTC parsing rather
  // than letting JS interpret the space-separated form as local time.
  const iso = s.includes("T") ? s : s.replace(" ", "T");
  const withZone = /[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`;
  const d = new Date(withZone);
  return Number.isNaN(d.getTime()) ? null : d;
}

function strArr(v: unknown): string[] {
  return Array.isArray(v) ? (v as string[]) : [];
}

async function readTable(
  conn: DuckDBConnection,
  sql: string,
): Promise<Record<string, unknown>[]> {
  const reader = await conn.runAndReadAll(sql);
  return reader.getRowObjectsJson() as Record<string, unknown>[];
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

// Conservative chunk size keeping (rows * cols) well under Postgres's
// 65535-bind-parameter-per-query limit.
function chunkSizeFor(numCols: number): number {
  return Math.max(1, Math.floor(50000 / Math.max(numCols, 1)));
}

type LoadSummary = {
  table: string;
  readFromDuckDb: number;
  loadedIntoPostgres: number;
  skipped: number;
  notes: string;
};

async function main() {
  const duckDbPath = resolveDuckDbPath();
  console.log(`Source (read-only): ${duckDbPath}`);

  const instance = await DuckDBInstance.create(duckDbPath, {
    access_mode: "READ_ONLY",
  });
  const conn = await instance.connect();
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter });

  const summaries: LoadSummary[] = [];

  try {
    // -----------------------------------------------------------------
    // 1. Players & Teams — upsert (never truncated, see header comment)
    // -----------------------------------------------------------------
    const playersRaw = await readTable(conn, "SELECT * FROM players");
    const teamsRaw = await readTable(conn, "SELECT * FROM teams");

    let playersLoaded = 0;
    for (const batch of chunk(playersRaw, 500)) {
      const values: unknown[] = [];
      const rowsSql = batch
        .map((r, i) => {
          const base = i * 4;
          values.push(r.player_id, r.player_name, r.country, r.player_url);
          return `($${base + 1},$${base + 2},$${base + 3},$${base + 4})`;
        })
        .join(",");
      const sql = `
        INSERT INTO players (id, handle, country, "sourceUrl")
        VALUES ${rowsSql}
        ON CONFLICT (id) DO UPDATE SET
          handle = EXCLUDED.handle,
          country = EXCLUDED.country,
          "sourceUrl" = EXCLUDED."sourceUrl"
      `;
      await prisma.$executeRawUnsafe(sql, ...values);
      playersLoaded += batch.length;
    }
    summaries.push({
      table: "players",
      readFromDuckDb: playersRaw.length,
      loadedIntoPostgres: playersLoaded,
      skipped: 0,
      notes: "upserted by id",
    });

    let teamsLoaded = 0;
    for (const batch of chunk(teamsRaw, 500)) {
      const values: unknown[] = [];
      const rowsSql = batch
        .map((r, i) => {
          const base = i * 4;
          values.push(r.team_id, r.team_name, r.country, r.team_url);
          return `($${base + 1},$${base + 2},$${base + 3},$${base + 4})`;
        })
        .join(",");
      const sql = `
        INSERT INTO teams (id, name, country, "sourceUrl")
        VALUES ${rowsSql}
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          country = EXCLUDED.country,
          "sourceUrl" = EXCLUDED."sourceUrl"
      `;
      await prisma.$executeRawUnsafe(sql, ...values);
      teamsLoaded += batch.length;
    }
    summaries.push({
      table: "teams",
      readFromDuckDb: teamsRaw.length,
      loadedIntoPostgres: teamsLoaded,
      skipped: 0,
      notes: "upserted by id",
    });

    // -----------------------------------------------------------------
    // 2. Truncate + reload the mirrored fact tables (one transaction)
    // -----------------------------------------------------------------
    const matchesRaw = await readTable(conn, "SELECT * FROM matches");
    const mapsRaw = await readTable(conn, "SELECT * FROM maps");
    const roundsRaw = await readTable(conn, "SELECT * FROM rounds");
    const playerMapRaw = await readTable(conn, "SELECT * FROM player_map");
    const killMatrixRaw = await readTable(conn, "SELECT * FROM kill_matrix");
    const notablesRaw = await readTable(conn, "SELECT * FROM notables");

    await prisma.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(
          `TRUNCATE TABLE notables, kill_matrix, rounds, player_map, maps, matches, player_team_stints RESTART IDENTITY`,
        );

        // matches
        const matches = matchesRaw.map((r) => ({
          id: String(r.match_id),
          sourceUrl: (r.url as string) ?? null,
          event: (r.event as string) ?? null,
          eventId: (r.event_id as number) ?? null,
          eventSlug: (r.event_slug as string) ?? null,
          seriesText: (r.series_text as string) ?? null,
          seriesStage: (r.series_stage as string) ?? null,
          seriesRound: (r.series_round as string) ?? null,
          dateText: (r.date_text as string) ?? null,
          tsEt: (r.ts_et as string) ?? null,
          utcTimestamp: parseTs(r.utc_timestamp),
          patch: (r.patch as string) ?? null,
          team0Id: (r.team0_id as number) ?? null,
          team1Id: (r.team1_id as number) ?? null,
          score0: (r.score0 as number) ?? null,
          score1: (r.score1 as number) ?? null,
          status: (r.status as string) ?? null,
          listingStatus: (r.listing_status as string) ?? null,
          format: (r.format as string) ?? null,
          veto: strArr(r.veto),
          fetchedOverview: (r.fetched_overview as boolean) ?? null,
          fetchedPerformance: (r.fetched_performance as boolean) ?? null,
          fetchedEconomy: (r.fetched_economy as boolean) ?? null,
          isInternational: (r.is_international as boolean) ?? null,
          region: (r.region as string) ?? null,
          isShowmatch: (r.is_showmatch as boolean) ?? null,
        }));
        let matchesLoaded = 0;
        for (const b of chunk(matches, chunkSizeFor(24))) {
          const res = await tx.match.createMany({ data: b });
          matchesLoaded += res.count;
        }
        summaries.push({
          table: "matches",
          readFromDuckDb: matchesRaw.length,
          loadedIntoPostgres: matchesLoaded,
          skipped: matchesRaw.length - matchesLoaded,
          notes: "",
        });

        // maps
        const maps = mapsRaw.map((r) => ({
          matchId: String(r.match_id),
          gameId: String(r.game_id),
          mapName: (r.map_name as string) ?? null,
          pickedByTeam: (r.picked_by_team as number) ?? null,
          duration: (r.duration as string) ?? null,
          score0: (r.score0 as number) ?? null,
          score1: (r.score1 as number) ?? null,
          performanceAvailable: Boolean(r.performance_available),
          economyAvailable: Boolean(r.economy_available),
        }));
        let mapsLoaded = 0;
        for (const b of chunk(maps, chunkSizeFor(9))) {
          const res = await tx.map.createMany({ data: b });
          mapsLoaded += res.count;
        }
        summaries.push({
          table: "maps",
          readFromDuckDb: mapsRaw.length,
          loadedIntoPostgres: mapsLoaded,
          skipped: mapsRaw.length - mapsLoaded,
          notes: "",
        });

        // rounds
        const rounds = roundsRaw.map((r) => ({
          matchId: String(r.match_id),
          gameId: String(r.game_id),
          roundNum: r.round_num as number,
          winnerTeam: (r.winner_team as number) ?? null,
          side: (r.side as string) ?? null,
          outcome: (r.outcome as string) ?? null,
          loadoutT0: (r.loadout_t0 as number) ?? null,
          loadoutT1: (r.loadout_t1 as number) ?? null,
          bankT0: (r.bank_t0 as number) ?? null,
          bankT1: (r.bank_t1 as number) ?? null,
        }));
        let roundsLoaded = 0;
        for (const b of chunk(rounds, chunkSizeFor(10))) {
          const res = await tx.round.createMany({ data: b });
          roundsLoaded += res.count;
        }
        summaries.push({
          table: "rounds",
          readFromDuckDb: roundsRaw.length,
          loadedIntoPostgres: roundsLoaded,
          skipped: roundsRaw.length - roundsLoaded,
          notes: "",
        });

        // player_map (teamId resolved in a follow-up UPDATE, not here)
        const playerMap = playerMapRaw.map((r) => ({
          playerId: r.player_id as number,
          matchId: String(r.match_id),
          gameId: String(r.game_id),
          teamIdx: r.team_idx as number,
          teamId: null as number | null,
          agents: strArr(r.agents),
          ratingAll: (r.rating_all as number) ?? null,
          ratingAtk: (r.rating_atk as number) ?? null,
          ratingDef: (r.rating_def as number) ?? null,
          acsAll: (r.acs_all as number) ?? null,
          acsAtk: (r.acs_atk as number) ?? null,
          acsDef: (r.acs_def as number) ?? null,
          adrAll: (r.adr_all as number) ?? null,
          adrAtk: (r.adr_atk as number) ?? null,
          adrDef: (r.adr_def as number) ?? null,
          killsAll: (r.kills_all as number) ?? null,
          killsAtk: (r.kills_atk as number) ?? null,
          killsDef: (r.kills_def as number) ?? null,
          deathsAll: (r.deaths_all as number) ?? null,
          deathsAtk: (r.deaths_atk as number) ?? null,
          deathsDef: (r.deaths_def as number) ?? null,
          assistsAll: (r.assists_all as number) ?? null,
          assistsAtk: (r.assists_atk as number) ?? null,
          assistsDef: (r.assists_def as number) ?? null,
          fkAll: (r.fk_all as number) ?? null,
          fkAtk: (r.fk_atk as number) ?? null,
          fkDef: (r.fk_def as number) ?? null,
          fdAll: (r.fd_all as number) ?? null,
          fdAtk: (r.fd_atk as number) ?? null,
          fdDef: (r.fd_def as number) ?? null,
          kastAll: (r.kast_all as number) ?? null,
          kastAtk: (r.kast_atk as number) ?? null,
          kastDef: (r.kast_def as number) ?? null,
          hsPctAll: (r.hs_pct_all as number) ?? null,
          hsPctAtk: (r.hs_pct_atk as number) ?? null,
          hsPctDef: (r.hs_pct_def as number) ?? null,
          twoK: (r.two_k as number) ?? null,
          threeK: (r.three_k as number) ?? null,
          fourK: (r.four_k as number) ?? null,
          fiveK: (r.five_k as number) ?? null,
          clutch1v1: (r.clutch_1v1 as number) ?? null,
          clutch1v2: (r.clutch_1v2 as number) ?? null,
          clutch1v3: (r.clutch_1v3 as number) ?? null,
          clutch1v4: (r.clutch_1v4 as number) ?? null,
          clutch1v5: (r.clutch_1v5 as number) ?? null,
          econ: (r.econ as number) ?? null,
          plants: (r.plants as number) ?? null,
          defuses: (r.defuses as number) ?? null,
        }));
        let playerMapLoaded = 0;
        for (const b of chunk(playerMap, chunkSizeFor(48))) {
          const res = await tx.playerMapStat.createMany({ data: b });
          playerMapLoaded += res.count;
        }
        summaries.push({
          table: "player_map",
          readFromDuckDb: playerMapRaw.length,
          loadedIntoPostgres: playerMapLoaded,
          skipped: playerMapRaw.length - playerMapLoaded,
          notes: "",
        });

        // kill_matrix
        const killMatrix = killMatrixRaw.map((r) => ({
          matchId: String(r.match_id),
          gameId: String(r.game_id),
          rowPlayerId: r.row_player_id as number,
          colPlayerId: r.col_player_id as number,
          kills: (r.kills as number) ?? null,
          deaths: (r.deaths as number) ?? null,
          opKills: (r.op_kills as number) ?? null,
          opDeaths: (r.op_deaths as number) ?? null,
          fkKills: (r.fk_kills as number) ?? null,
          fkDeaths: (r.fk_deaths as number) ?? null,
        }));
        let killMatrixLoaded = 0;
        for (const b of chunk(killMatrix, chunkSizeFor(10))) {
          const res = await tx.killMatrixEntry.createMany({ data: b });
          killMatrixLoaded += res.count;
        }
        summaries.push({
          table: "kill_matrix",
          readFromDuckDb: killMatrixRaw.length,
          loadedIntoPostgres: killMatrixLoaded,
          skipped: killMatrixRaw.length - killMatrixLoaded,
          notes: "",
        });

        // notables
        const notables = notablesRaw.map((r) => ({
          playerId: r.player_id as number,
          matchId: String(r.match_id),
          gameId: String(r.game_id),
          playerTeamIdx: (r.player_team_idx as number) ?? null,
          statType: r.stat_type as string,
          roundNum: (r.round_num as number) ?? null,
          opponents: (r.opponents ?? []) as Prisma.InputJsonValue,
        }));
        let notablesLoaded = 0;
        for (const b of chunk(notables, chunkSizeFor(7))) {
          const res = await tx.notableEvent.createMany({ data: b });
          notablesLoaded += res.count;
        }
        summaries.push({
          table: "notables",
          readFromDuckDb: notablesRaw.length,
          loadedIntoPostgres: notablesLoaded,
          skipped: notablesRaw.length - notablesLoaded,
          notes: "",
        });

        // -------------------------------------------------------------
        // 3. Resolve PlayerMapStat.teamId from teamIdx + parent match
        // -------------------------------------------------------------
        await tx.$executeRawUnsafe(`
          UPDATE player_map pm
          SET "teamId" = CASE WHEN pm."teamIdx" = 0 THEN m."team0Id" ELSE m."team1Id" END
          FROM matches m
          WHERE pm."matchId" = m.id
        `);

        // -------------------------------------------------------------
        // 4. Recompute PlayerTeamStint (gaps-and-islands over resolved
        //    teamId per player, ordered by match date)
        //
        //    IMPORTANT: every map within one series shares the same
        //    matches.utcTimestamp (it's match-level, not per-map), so
        //    ORDER BY ts alone is full of ties. Postgres does NOT
        //    guarantee two separate ROW_NUMBER() window functions break
        //    ties the same way unless the ORDER BY is a full total order
        //    — without a secondary key, rn and rn_team could tie-break
        //    inconsistently and fragment one real stint into many
        //    spurious single-map "islands" (found via a duplicated-roster
        //    bug in /api/teams/[id] — e.g. one player showing 3 rows for
        //    the same team). Adding matchId+gameId as a secondary sort
        //    key makes both window functions see an identical ordering.
        // -------------------------------------------------------------
        await tx.$executeRawUnsafe(`
          INSERT INTO player_team_stints ("playerId", "teamId", "startDate", "endDate", "mapsPlayed")
          SELECT "playerId", "teamId", MIN(ts), MAX(ts), COUNT(*)
          FROM (
            SELECT *, (rn - rn_team) AS grp
            FROM (
              SELECT
                pm."playerId",
                pm."teamId",
                m."utcTimestamp" AS ts,
                ROW_NUMBER() OVER (PARTITION BY pm."playerId" ORDER BY m."utcTimestamp", pm."matchId", pm."gameId") AS rn,
                ROW_NUMBER() OVER (PARTITION BY pm."playerId", pm."teamId" ORDER BY m."utcTimestamp", pm."matchId", pm."gameId") AS rn_team
              FROM player_map pm
              JOIN matches m ON pm."matchId" = m.id
              WHERE pm."teamId" IS NOT NULL AND m."utcTimestamp" IS NOT NULL
            ) ordered
          ) grouped
          GROUP BY "playerId", "teamId", grp
        `);
      },
      { timeout: 300_000, maxWait: 30_000 },
    );

    // -----------------------------------------------------------------
    // 5. Sanity check: Postgres counts vs. DuckDB source counts
    // -----------------------------------------------------------------
    const sourceCounts: Record<string, number> = {};
    for (const t of [
      "matches",
      "maps",
      "rounds",
      "player_map",
      "kill_matrix",
      "notables",
      "players",
      "teams",
    ]) {
      const r = await readTable(conn, `SELECT COUNT(*) AS n FROM ${t}`);
      sourceCounts[t] = Number(r[0].n);
    }

    const pgCounts: Record<string, number> = {
      matches: await prisma.match.count(),
      maps: await prisma.map.count(),
      rounds: await prisma.round.count(),
      player_map: await prisma.playerMapStat.count(),
      kill_matrix: await prisma.killMatrixEntry.count(),
      notables: await prisma.notableEvent.count(),
      players: await prisma.player.count(),
      teams: await prisma.team.count(),
    };

    const stintCount = await prisma.playerTeamStint.count();

    // -----------------------------------------------------------------
    // 6. Print summary
    // -----------------------------------------------------------------
    console.log("\n=== ETL load summary ===");
    for (const s of summaries) {
      console.log(
        `${s.table.padEnd(12)} read=${s.readFromDuckDb.toString().padStart(7)}  loaded=${s.loadedIntoPostgres.toString().padStart(7)}  skipped=${s.skipped}${s.notes ? "  (" + s.notes + ")" : ""}`,
      );
    }
    console.log(`player_team_stints derived: ${stintCount} rows`);

    console.log("\n=== Sanity check: Postgres count vs. DuckDB source count ===");
    let allMatch = true;
    for (const t of Object.keys(sourceCounts)) {
      const match = sourceCounts[t] === pgCounts[t];
      allMatch = allMatch && match;
      console.log(
        `${t.padEnd(12)} duckdb=${sourceCounts[t].toString().padStart(7)}  postgres=${pgCounts[t].toString().padStart(7)}  ${match ? "OK" : "MISMATCH"}`,
      );
    }
    console.log(allMatch ? "\nAll counts match." : "\nCOUNT MISMATCH DETECTED — investigate before proceeding.");
  } finally {
    conn.disconnectSync();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("ETL failed:", err);
  process.exitCode = 1;
});
