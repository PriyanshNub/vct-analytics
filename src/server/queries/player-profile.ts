import { cache } from "react";
import { prisma } from "@/server/db";
import { gated, gatedAverage } from "@/lib/gating";
import { roleForAgent } from "@/lib/agent-roles";
import { toRecentMatch, type RecentMatchRow } from "./recent-match";

function getMapStats(playerId: number) {
  return prisma.playerMapStat.findMany({
    where: { playerId },
    include: { map: { select: { performanceAvailable: true, economyAvailable: true, score0: true, score1: true } } },
  });
}

type MapStat = Awaited<ReturnType<typeof getMapStats>>[number];

type AveragedField = "ratingAll" | "mprAll" | "acsAll" | "adrAll" | "kastAll" | "hsPctAll" | "fkAll" | "fdAll";
type SummedField =
  | "twoK" | "threeK" | "fourK" | "fiveK"
  | "clutch1v1" | "clutch1v2" | "clutch1v3" | "clutch1v4" | "clutch1v5";

/** Career totals and averages, computed from every map the player played. */
function careerStats(mapStats: MapStat[]) {
  const total = (field: "killsAll" | "deathsAll" | "assistsAll") =>
    mapStats.reduce((sum, m) => sum + (m[field] ?? 0), 0);
  const average = (field: AveragedField) =>
    gatedAverage(mapStats.map((m) => ({ value: m[field], performanceAvailable: m.map.performanceAvailable })));
  const performanceMaps = mapStats.filter((m) => m.map.performanceAvailable);
  const sum = (field: SummedField) =>
    gated(performanceMaps.reduce((acc, m) => acc + (m[field] ?? 0), 0), performanceMaps.length > 0);

  const kills = total("killsAll");
  const deaths = total("deathsAll");

  return {
    maps: mapStats.length,
    kills,
    deaths,
    assists: total("assistsAll"),
    kd: deaths > 0 ? kills / deaths : kills,
    rating: average("ratingAll"),
    mpr: average("mprAll"),
    acs: average("acsAll"),
    adr: average("adrAll"),
    kast: average("kastAll"),
    hsPct: average("hsPctAll"),
    fk: average("fkAll"),
    fd: average("fdAll"),
    econ: gatedAverage(mapStats.map((m) => ({ value: m.econ, performanceAvailable: m.map.economyAvailable }))),
    multikills: { twoK: sum("twoK"), threeK: sum("threeK"), fourK: sum("fourK"), fiveK: sum("fiveK") },
    clutches: {
      v1: sum("clutch1v1"),
      v2: sum("clutch1v2"),
      v3: sum("clutch1v3"),
      v4: sum("clutch1v4"),
      v5: sum("clutch1v5"),
    },
  };
}

function wonMap({ teamIdx, map: { score0, score1 } }: MapStat): boolean {
  if (score0 === null || score1 === null) return false;
  return (teamIdx === 0 && score0 > score1) || (teamIdx === 1 && score1 > score0);
}

/** Maps, pick rate and win rate per agent (agents[0] is the primary one). */
function agentPool(mapStats: MapStat[]) {
  const agents = new Map<string, { maps: number; wins: number }>();
  for (const stat of mapStats) {
    const agent = stat.agents[0];
    if (!agent) continue;
    const entry = agents.get(agent) ?? { maps: 0, wins: 0 };
    entry.maps += 1;
    if (wonMap(stat)) entry.wins += 1;
    agents.set(agent, entry);
  }

  return [...agents]
    .map(([agent, { maps, wins }]) => ({
      agent,
      role: roleForAgent(agent),
      maps,
      pickRate: maps / mapStats.length,
      winRate: wins / maps,
    }))
    .sort((a, b) => b.maps - a.maps);
}

/**
 * Used by both GET /api/players/:id and the /players/[id] page (the Server
 * Component calls this directly, no HTTP round trip). Returns null for an
 * unknown id. cache() dedupes the call between metadata and page render.
 */
export const getPlayerProfile = cache(async function getPlayerProfile(id: number) {
  const player = await prisma.player.findUnique({ where: { id } });
  if (!player) return null;

  const [mapStats, latestStint, glickoHistory, recentMatches] = await Promise.all([
    getMapStats(id),
    prisma.playerTeamStint.findFirst({
      where: { playerId: id },
      orderBy: { startDate: "desc" },
      include: { team: { select: { id: true, name: true, country: true } } },
    }),
    prisma.glickoRatingHistory.findMany({
      where: { playerId: id },
      orderBy: { ratingPeriodEnd: "asc" },
      select: {
        ratingPeriodEnd: true,
        rating: true,
        ratingDeviation: true,
        volatility: true,
        mapsInPeriod: true,
        usedMprWeighting: true,
      },
    }),
    prisma.$queryRaw<RecentMatchRow[]>`
      SELECT DISTINCT
        m.id AS "matchId", m.event, m."utcTimestamp",
        (CASE WHEN pm."teamId" = m."team0Id" THEN m."team1Id" ELSE m."team0Id" END) AS "opponentId",
        opp.name AS "opponentName",
        (CASE WHEN pm."teamId" = m."team0Id" THEN m."score0" ELSE m."score1" END) AS "ourScore",
        (CASE WHEN pm."teamId" = m."team0Id" THEN m."score1" ELSE m."score0" END) AS "theirScore"
      FROM player_map pm
      JOIN matches m ON pm."matchId" = m.id
      LEFT JOIN teams opp ON opp.id = (CASE WHEN pm."teamId" = m."team0Id" THEN m."team1Id" ELSE m."team0Id" END)
      WHERE pm."playerId" = ${id} AND m."utcTimestamp" IS NOT NULL
      ORDER BY m."utcTimestamp" DESC
      LIMIT 10
    `,
  ]);

  const pool = agentPool(mapStats);

  return {
    id: player.id,
    handle: player.handle,
    country: player.country,
    role: pool[0]?.role ?? null, // role of the most-played agent
    currentTeam: latestStint?.team ?? null,
    stats: careerStats(mapStats),
    agentPool: pool,
    recentMatches: recentMatches.map(toRecentMatch),
    glicko: {
      current: gated(player.currentGlickoRating, player.currentGlickoRating !== null),
      currentRd: gated(player.currentGlickoRD, player.currentGlickoRD !== null),
      updatedAt: player.glickoUpdatedAt,
      history: glickoHistory,
    },
  };
});

export type PlayerProfile = NonNullable<Awaited<ReturnType<typeof getPlayerProfile>>>;
