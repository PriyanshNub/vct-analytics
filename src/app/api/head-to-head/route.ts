import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { handleApiRoute } from "@/lib/api-response";
import { yearSchema, regionSchema, parseParams } from "@/lib/validation";
import { regionFilterSql, yearFilterSql } from "@/lib/sql-filters";

const querySchema = z.object({
  tab: z.enum(["differentials", "most_stomps", "most_stomped"]).default("differentials"),
  mode: z.enum(["series", "map"]).default("series"),
  rankBy: z.enum(["diff", "per_round"]).default("diff"),
  year: yearSchema,
  region: regionSchema,
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

// Qualifying threshold for a "stomp" — the reference site's own copy:
// "where one player out-killed the other by 10 or more."
const STOMP_THRESHOLD = 10;

type StompRow = {
  matchId: string;
  gameId: string | null;
  killerId: number;
  killerHandle: string;
  killerCountry: string | null;
  victimId: number;
  victimHandle: string;
  victimCountry: string | null;
  kFor: number;
  kAgainst: number;
  diff: number;
  rounds: number;
  event: string | null;
  utcTimestamp: Date | null;
  team0Name: string | null;
  team1Name: string | null;
};

/**
 * The qualifying stomps list — shared by all 3 tabs (differentials shows
 * it directly; most_stomps/most_stomped aggregate it by player).
 *
 * kill_matrix stores one row per (rowPlayer, colPlayer) pair per map, not
 * two (the same structural quirk found and fixed for /stats' OP column):
 * `kills` is rowPlayer's kills on colPlayer, `deaths` in that same row is
 * colPlayer's kills on rowPlayer (the reciprocal direction). pair_kills
 * normalizes both directions into one (killer, victim, kills) shape, agg
 * sums across the mode's grain (whole series, or one map), and the
 * self-join on the reciprocal pair (a.killer=b.victim AND a.victim=
 * b.killer, deduped via a.killer < a.victim) turns two directional totals
 * into one matchup with a clear killer/victim/diff.
 */
async function getStomps(
  mode: "series" | "map",
  yearFilter: Prisma.Sql,
  regionFilter: Prisma.Sql,
): Promise<StompRow[]> {
  if (mode === "map") {
    return prisma.$queryRaw<StompRow[]>`
      WITH pair_kills AS (
        SELECT "matchId", "gameId", "rowPlayerId" AS killer, "colPlayerId" AS victim, kills FROM kill_matrix
        UNION ALL
        SELECT "matchId", "gameId", "colPlayerId" AS killer, "rowPlayerId" AS victim, deaths AS kills FROM kill_matrix
      ),
      matchups AS (
        SELECT a."matchId", a."gameId", a.killer AS p1, a.victim AS p2, a.kills AS k1, b.kills AS k2
        FROM pair_kills a
        JOIN pair_kills b ON a."matchId" = b."matchId" AND a."gameId" = b."gameId"
          AND a.killer = b.victim AND a.victim = b.killer AND a.killer < a.victim
      )
      SELECT
        mu."matchId", mu."gameId",
        (CASE WHEN mu.k1 >= mu.k2 THEN mu.p1 ELSE mu.p2 END) AS "killerId",
        pk.handle AS "killerHandle", pk.country AS "killerCountry",
        (CASE WHEN mu.k1 >= mu.k2 THEN mu.p2 ELSE mu.p1 END) AS "victimId",
        pv.handle AS "victimHandle", pv.country AS "victimCountry",
        GREATEST(mu.k1, mu.k2) AS "kFor",
        LEAST(mu.k1, mu.k2) AS "kAgainst",
        (GREATEST(mu.k1, mu.k2) - LEAST(mu.k1, mu.k2)) AS diff,
        (mp."score0" + mp."score1") AS rounds,
        m.event, m."utcTimestamp",
        t0.name AS "team0Name", t1.name AS "team1Name"
      FROM matchups mu
      JOIN maps mp ON mp."matchId" = mu."matchId" AND mp."gameId" = mu."gameId"
      JOIN matches m ON m.id = mu."matchId"
      JOIN players pk ON pk.id = (CASE WHEN mu.k1 >= mu.k2 THEN mu.p1 ELSE mu.p2 END)
      JOIN players pv ON pv.id = (CASE WHEN mu.k1 >= mu.k2 THEN mu.p2 ELSE mu.p1 END)
      LEFT JOIN teams t0 ON t0.id = m."team0Id"
      LEFT JOIN teams t1 ON t1.id = m."team1Id"
      WHERE (GREATEST(mu.k1, mu.k2) - LEAST(mu.k1, mu.k2)) >= ${STOMP_THRESHOLD}
        AND mp."score0" IS NOT NULL AND mp."score1" IS NOT NULL
        ${yearFilter} ${regionFilter}
    `;
  }

  return prisma.$queryRaw<StompRow[]>`
    WITH pair_kills AS (
      SELECT "matchId", "rowPlayerId" AS killer, "colPlayerId" AS victim, kills FROM kill_matrix
      UNION ALL
      SELECT "matchId", "colPlayerId" AS killer, "rowPlayerId" AS victim, deaths AS kills FROM kill_matrix
    ),
    agg AS (
      -- SUM() over an integer column widens to bigint in Postgres
      -- regardless of the input size — cast back down (kill counts fit
      -- comfortably in int4) so Prisma doesn't hand back a native JS
      -- BigInt, which plain arithmetic/Array.sort chokes on downstream.
      SELECT "matchId", killer, victim, SUM(kills)::int AS kills
      FROM pair_kills
      GROUP BY "matchId", killer, victim
    ),
    matchups AS (
      SELECT a."matchId", a.killer AS p1, a.victim AS p2, a.kills AS k1, b.kills AS k2
      FROM agg a
      JOIN agg b ON a."matchId" = b."matchId" AND a.killer = b.victim AND a.victim = b.killer AND a.killer < a.victim
    ),
    rounds_per_match AS (
      SELECT "matchId", SUM("score0" + "score1")::int AS rounds
      FROM maps
      WHERE "score0" IS NOT NULL AND "score1" IS NOT NULL
      GROUP BY "matchId"
    )
    SELECT
      mu."matchId", NULL AS "gameId",
      (CASE WHEN mu.k1 >= mu.k2 THEN mu.p1 ELSE mu.p2 END) AS "killerId",
      pk.handle AS "killerHandle", pk.country AS "killerCountry",
      (CASE WHEN mu.k1 >= mu.k2 THEN mu.p2 ELSE mu.p1 END) AS "victimId",
      pv.handle AS "victimHandle", pv.country AS "victimCountry",
      GREATEST(mu.k1, mu.k2) AS "kFor",
      LEAST(mu.k1, mu.k2) AS "kAgainst",
      (GREATEST(mu.k1, mu.k2) - LEAST(mu.k1, mu.k2)) AS diff,
      r.rounds,
      m.event, m."utcTimestamp",
      t0.name AS "team0Name", t1.name AS "team1Name"
    FROM matchups mu
    JOIN rounds_per_match r ON r."matchId" = mu."matchId"
    JOIN matches m ON m.id = mu."matchId"
    JOIN players pk ON pk.id = (CASE WHEN mu.k1 >= mu.k2 THEN mu.p1 ELSE mu.p2 END)
    JOIN players pv ON pv.id = (CASE WHEN mu.k1 >= mu.k2 THEN mu.p2 ELSE mu.p1 END)
    LEFT JOIN teams t0 ON t0.id = m."team0Id"
    LEFT JOIN teams t1 ON t1.id = m."team1Id"
    WHERE (GREATEST(mu.k1, mu.k2) - LEAST(mu.k1, mu.k2)) >= ${STOMP_THRESHOLD}
      ${yearFilter} ${regionFilter}
  `;
}

export async function GET(req: NextRequest) {
  return handleApiRoute(async () => {
    const q = parseParams(querySchema, req.nextUrl.searchParams);
    const yearFilter = yearFilterSql(q.year);
    const regionFilter = regionFilterSql(q.region);

    const stomps = await getStomps(q.mode, yearFilter, regionFilter);

    if (q.tab === "differentials") {
      const sorted = [...stomps].sort((a, b) =>
        q.rankBy === "per_round" ? b.diff / b.rounds - a.diff / a.rounds : b.diff - a.diff,
      );
      return NextResponse.json({
        tab: q.tab,
        mode: q.mode,
        totalStomps: stomps.length,
        records: sorted.slice(0, q.limit).map((r) => ({
          matchId: r.matchId,
          gameId: r.gameId,
          killer: { id: r.killerId, handle: r.killerHandle, country: r.killerCountry },
          victim: { id: r.victimId, handle: r.victimHandle, country: r.victimCountry },
          kFor: r.kFor,
          kAgainst: r.kAgainst,
          diff: r.diff,
          diffPerRound: r.diff / r.rounds,
          matchup: `${r.team0Name} vs ${r.team1Name}`,
          event: r.event,
          date: r.utcTimestamp,
        })),
      });
    }

    // most_stomps / most_stomped: aggregate the qualifying list by player.
    const byPlayer = new Map<number, { handle: string; country: string | null; count: number }>();
    for (const r of stomps) {
      const id = q.tab === "most_stomps" ? r.killerId : r.victimId;
      const handle = q.tab === "most_stomps" ? r.killerHandle : r.victimHandle;
      const country = q.tab === "most_stomps" ? r.killerCountry : r.victimCountry;
      const cur = byPlayer.get(id) ?? { handle, country, count: 0 };
      cur.count += 1;
      byPlayer.set(id, cur);
    }
    const leaderboard = [...byPlayer.entries()]
      .map(([id, v]) => ({ id, handle: v.handle, country: v.country, count: v.count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, q.limit);

    return NextResponse.json({
      tab: q.tab,
      mode: q.mode,
      totalStomps: stomps.length,
      records: leaderboard,
    });
  });
}
