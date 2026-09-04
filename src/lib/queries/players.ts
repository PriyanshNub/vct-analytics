import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { gatedAverage } from "@/lib/gating";

type PlayerAggRow = {
  id: number;
  handle: string;
  country: string | null;
  maps: bigint;
  rounds: bigint;
  kills: bigint;
  deaths: bigint;
  lastPlayed: Date | null;
};

type RatingRow = { playerId: number; ratingAll: number | null; performanceAvailable: boolean };

export type PlayerIndexRow = {
  id: number;
  handle: string;
  country: string | null;
  maps: number;
  rounds: number;
  kills: number;
  deaths: number;
  kd: number;
  rating: { value: number | null; available: boolean };
  lastPlayed: Date | null;
};

/**
 * The player index query, shared by GET /api/players (paginated, public
 * API contract) and the /players page (fetches the whole alphabetized
 * list in one call — the reference site's A-Z page isn't paginated, it's
 * one long page with anchor-nav sections, so the page passes a large
 * pageSize rather than going through the API's 200-row cap).
 */
export async function getPlayersIndex({
  letter,
  page = 1,
  pageSize = 50,
}: {
  letter?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ players: PlayerIndexRow[]; total: number }> {
  const offset = (page - 1) * pageSize;

  const letterFilter =
    letter === undefined
      ? Prisma.sql`TRUE`
      : letter === "#"
        ? Prisma.sql`p.handle !~ '^[A-Za-z]'`
        : Prisma.sql`p.handle ILIKE ${letter + "%"}`;

  const rows = await prisma.$queryRaw<PlayerAggRow[]>`
    SELECT
      p.id, p.handle, p.country,
      COUNT(*)::bigint AS maps,
      COALESCE(SUM(mp."score0" + mp."score1"), 0)::bigint AS rounds,
      COALESCE(SUM(pm."killsAll"), 0)::bigint AS kills,
      COALESCE(SUM(pm."deathsAll"), 0)::bigint AS deaths,
      MAX(m."utcTimestamp") AS "lastPlayed"
    FROM players p
    JOIN player_map pm ON pm."playerId" = p.id
    JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
    JOIN matches m ON pm."matchId" = m.id
    WHERE ${letterFilter}
    GROUP BY p.id, p.handle, p.country
    ORDER BY LOWER(p.handle) ASC
    LIMIT ${pageSize} OFFSET ${offset}
  `;

  const totalRow = await prisma.$queryRaw<{ count: bigint }[]>`
    SELECT COUNT(DISTINCT p.id)::bigint AS count
    FROM players p
    JOIN player_map pm ON pm."playerId" = p.id
    WHERE ${letterFilter}
  `;

  const playerIds = rows.map((r) => r.id);
  const ratingRows = playerIds.length
    ? await prisma.$queryRaw<RatingRow[]>`
        SELECT pm."playerId", pm."ratingAll", mp."performanceAvailable"
        FROM player_map pm
        JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
        WHERE pm."playerId" IN (${Prisma.join(playerIds)})
      `
    : [];
  const ratingsByPlayer = new Map<number, RatingRow[]>();
  for (const r of ratingRows) {
    const list = ratingsByPlayer.get(r.playerId) ?? [];
    list.push(r);
    ratingsByPlayer.set(r.playerId, list);
  }

  const players = rows.map((r) => {
    const ratingAgg = gatedAverage(
      (ratingsByPlayer.get(r.id) ?? []).map((x) => ({
        value: x.ratingAll,
        performanceAvailable: x.performanceAvailable,
      })),
    );
    const kills = Number(r.kills);
    const deaths = Number(r.deaths);
    return {
      id: r.id,
      handle: r.handle,
      country: r.country,
      maps: Number(r.maps),
      rounds: Number(r.rounds),
      kills,
      deaths,
      kd: deaths > 0 ? kills / deaths : kills > 0 ? kills : 0,
      rating: { value: ratingAgg.value, available: ratingAgg.available },
      lastPlayed: r.lastPlayed,
    };
  });

  return { players, total: Number(totalRow[0]?.count ?? 0) };
}
