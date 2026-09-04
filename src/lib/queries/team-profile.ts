import { cache } from "react";
import { prisma } from "@/lib/db";

type RosterRow = { playerId: number; handle: string; country: string | null; startDate: Date; mapsPlayed: number };
type RecentMatchRow = {
  matchId: string;
  event: string | null;
  utcTimestamp: Date | null;
  opponentId: number | null;
  opponentName: string | null;
  ourScore: number | null;
  theirScore: number | null;
};
type MapWinRateRow = { mapName: string | null; played: bigint; wins: bigint };

/** Shared by GET /api/teams/:id and the /teams/[id] page — same pattern
 *  as getPlayerProfile (see src/lib/queries/player-profile.ts). */
export const getTeamProfile = cache(async function getTeamProfile(id: number) {
  const team = await prisma.team.findUnique({ where: { id } });
  if (!team) return null;

  // Current roster: players whose most recent stint (across any team) is
  // with this team — the recency-based approximation flagged in
  // PLANNING.md §5 (no explicit "active" flag exists in the source).
  const [roster, recentMatches, mapWinRates] = await Promise.all([
    prisma.$queryRaw<RosterRow[]>`
      SELECT s."playerId", p.handle, p.country, s."startDate", s."mapsPlayed"
      FROM player_team_stints s
      JOIN players p ON s."playerId" = p.id
      WHERE s."teamId" = ${id}
        AND NOT EXISTS (
          SELECT 1 FROM player_team_stints s2
          WHERE s2."playerId" = s."playerId" AND s2."startDate" > s."startDate"
        )
      ORDER BY s."startDate" DESC
    `,
    prisma.$queryRaw<RecentMatchRow[]>`
      SELECT
        m.id AS "matchId", m.event, m."utcTimestamp",
        (CASE WHEN m."team0Id" = ${id} THEN m."team1Id" ELSE m."team0Id" END) AS "opponentId",
        opp.name AS "opponentName",
        (CASE WHEN m."team0Id" = ${id} THEN m."score0" ELSE m."score1" END) AS "ourScore",
        (CASE WHEN m."team0Id" = ${id} THEN m."score1" ELSE m."score0" END) AS "theirScore"
      FROM matches m
      LEFT JOIN teams opp ON opp.id = (CASE WHEN m."team0Id" = ${id} THEN m."team1Id" ELSE m."team0Id" END)
      WHERE (m."team0Id" = ${id} OR m."team1Id" = ${id}) AND m."utcTimestamp" IS NOT NULL
      ORDER BY m."utcTimestamp" DESC
      LIMIT 10
    `,
    prisma.$queryRaw<MapWinRateRow[]>`
      SELECT
        mp."mapName",
        COUNT(*)::bigint AS played,
        COUNT(*) FILTER (WHERE
          (m."team0Id" = ${id} AND mp."score0" > mp."score1") OR
          (m."team1Id" = ${id} AND mp."score1" > mp."score0")
        )::bigint AS wins
      FROM maps mp
      JOIN matches m ON mp."matchId" = m.id
      WHERE (m."team0Id" = ${id} OR m."team1Id" = ${id})
        AND mp."score0" IS NOT NULL AND mp."score1" IS NOT NULL AND mp."score0" <> mp."score1"
      GROUP BY mp."mapName"
      ORDER BY played DESC
    `,
  ]);

  return {
    id: team.id,
    name: team.name,
    country: team.country,
    roster: roster.map((r) => ({
      playerId: r.playerId,
      handle: r.handle,
      country: r.country,
      since: r.startDate,
      mapsPlayed: r.mapsPlayed,
    })),
    recentMatches: recentMatches.map((m) => ({
      matchId: m.matchId,
      event: m.event,
      date: m.utcTimestamp,
      opponent: m.opponentId ? { id: m.opponentId, name: m.opponentName } : null,
      score: { us: m.ourScore, them: m.theirScore },
      result: m.ourScore !== null && m.theirScore !== null ? (m.ourScore > m.theirScore ? "W" : "L") : null,
    })),
    mapWinRates: mapWinRates.map((r) => ({
      mapName: r.mapName,
      played: Number(r.played),
      wins: Number(r.wins),
      winRate: Number(r.played) > 0 ? Number(r.wins) / Number(r.played) : null,
    })),
  };
});

export type TeamProfile = NonNullable<Awaited<ReturnType<typeof getTeamProfile>>>;
