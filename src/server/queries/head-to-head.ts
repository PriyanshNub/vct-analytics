import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { limitSchema, regionSchema, yearSchema } from "@/server/params";
import { regionFilter, yearFilter } from "@/server/sql";

export const headToHeadSchema = z.object({
  tab: z.enum(["differentials", "most_stomps", "most_stomped"]).default("differentials"),
  mode: z.enum(["series", "map"]).default("series"),
  rankBy: z.enum(["diff", "per_round"]).default("diff"),
  year: yearSchema,
  region: regionSchema,
  limit: limitSchema(50),
});

type Params = z.infer<typeof headToHeadSchema>;

/** A "stomp": one player out-killed the other by at least this many. */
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

// The two modes differ only in the grain kills and rounds are summed to:
// one map, or a whole series (gameId collapses to '').
// SUM() of an int is a bigint in Postgres, hence the ::int casts.
const GRAIN = {
  map: {
    kills: Prisma.sql`SELECT "matchId", "gameId", killer, victim, kills FROM pair_kills`,
    rounds: Prisma.sql`
      SELECT "matchId", "gameId", "score0" + "score1" AS rounds FROM maps
      WHERE "score0" IS NOT NULL AND "score1" IS NOT NULL`,
  },
  series: {
    kills: Prisma.sql`
      SELECT "matchId", '' AS "gameId", killer, victim, SUM(kills)::int AS kills FROM pair_kills
      GROUP BY "matchId", killer, victim`,
    rounds: Prisma.sql`
      SELECT "matchId", '' AS "gameId", SUM("score0" + "score1")::int AS rounds FROM maps
      WHERE "score0" IS NOT NULL AND "score1" IS NOT NULL
      GROUP BY "matchId"`,
  },
};

/**
 * Every qualifying stomp. All three tabs are views of this one list.
 *
 * kill_matrix stores ONE row per pair per map: `kills` is row player on col
 * player, `deaths` is the reverse direction. So:
 *   pair_kills  - unfold into (killer, victim, kills), both directions
 *   grain_kills - sum to a map or a series
 *   matchups    - self-join A->B with B->A (killer < victim avoids duplicates)
 */
function queryStomps({ mode, year, region }: Params) {
  return prisma.$queryRaw<StompRow[]>`
    WITH pair_kills AS (
      SELECT "matchId", "gameId", "rowPlayerId" AS killer, "colPlayerId" AS victim, kills FROM kill_matrix
      UNION ALL
      SELECT "matchId", "gameId", "colPlayerId" AS killer, "rowPlayerId" AS victim, deaths AS kills FROM kill_matrix
    ),
    grain_kills AS (${GRAIN[mode].kills}),
    grain_rounds AS (${GRAIN[mode].rounds}),
    matchups AS (
      SELECT a."matchId", a."gameId",
        (CASE WHEN a.kills >= b.kills THEN a.killer ELSE a.victim END) AS "killerId",
        (CASE WHEN a.kills >= b.kills THEN a.victim ELSE a.killer END) AS "victimId",
        GREATEST(a.kills, b.kills) AS "kFor",
        LEAST(a.kills, b.kills) AS "kAgainst"
      FROM grain_kills a
      JOIN grain_kills b ON a."matchId" = b."matchId" AND a."gameId" = b."gameId"
        AND a.killer = b.victim AND a.victim = b.killer AND a.killer < a.victim
    )
    SELECT
      mu."matchId", NULLIF(mu."gameId", '') AS "gameId",
      mu."killerId", pk.handle AS "killerHandle", pk.country AS "killerCountry",
      mu."victimId", pv.handle AS "victimHandle", pv.country AS "victimCountry",
      mu."kFor", mu."kAgainst", (mu."kFor" - mu."kAgainst") AS diff,
      r.rounds,
      m.event, m."utcTimestamp",
      t0.name AS "team0Name", t1.name AS "team1Name"
    FROM matchups mu
    JOIN grain_rounds r ON r."matchId" = mu."matchId" AND r."gameId" = mu."gameId"
    JOIN matches m ON m.id = mu."matchId"
    JOIN players pk ON pk.id = mu."killerId"
    JOIN players pv ON pv.id = mu."victimId"
    LEFT JOIN teams t0 ON t0.id = m."team0Id"
    LEFT JOIN teams t1 ON t1.id = m."team1Id"
    WHERE mu."kFor" - mu."kAgainst" >= ${STOMP_THRESHOLD}
      ${yearFilter(year)} ${regionFilter(region)}
  `;
}

function toDifferential(r: StompRow) {
  return {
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
  };
}

/** How many stomps each player dealt (killer) or suffered (victim). */
function countByPlayer(stomps: StompRow[], role: "killer" | "victim") {
  const players = new Map<number, { id: number; handle: string; country: string | null; count: number }>();
  for (const s of stomps) {
    const id = s[`${role}Id`];
    const player = players.get(id) ?? { id, handle: s[`${role}Handle`], country: s[`${role}Country`], count: 0 };
    player.count += 1;
    players.set(id, player);
  }
  return [...players.values()].sort((a, b) => b.count - a.count);
}

export type Differential = Omit<ReturnType<typeof toDifferential>, "date"> & { date: string | null };
export type StompCount = ReturnType<typeof countByPlayer>[number];

export async function getHeadToHead(params: Params) {
  const { tab, mode, rankBy, limit } = params;
  const stomps = await queryStomps(params);
  const score = (s: StompRow) => (rankBy === "per_round" ? s.diff / s.rounds : s.diff);

  const records =
    tab === "differentials"
      ? [...stomps].sort((a, b) => score(b) - score(a)).slice(0, limit).map(toDifferential)
      : countByPlayer(stomps, tab === "most_stomps" ? "killer" : "victim").slice(0, limit);

  return { tab, mode, totalStomps: stomps.length, records };
}
