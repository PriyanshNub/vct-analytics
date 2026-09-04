import { cache } from "react";
import { prisma } from "@/lib/db";
import { gated, gatedAverage } from "@/lib/gating";
import { roleForAgent } from "@/lib/agent-roles";

type RecentMatchRow = {
  matchId: string;
  event: string | null;
  utcTimestamp: Date | null;
  opponentId: number | null;
  opponentName: string | null;
  ourScore: number | null;
  theirScore: number | null;
};

/**
 * Shared by GET /api/players/:id and the /players/[id] page (Server
 * Component calls this directly — no self-fetch-over-HTTP). Returns null
 * for an unknown id; the API route turns that into its 404 JSON contract,
 * the page calls notFound().
 */
export const getPlayerProfile = cache(async function getPlayerProfile(id: number) {
  const player = await prisma.player.findUnique({ where: { id } });
  if (!player) return null;

  const [mapStats, latestStint, glickoHistory, recentMatches] = await Promise.all([
    prisma.playerMapStat.findMany({
      where: { playerId: id },
      include: {
        map: { select: { performanceAvailable: true, economyAvailable: true, score0: true, score1: true } },
      },
    }),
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

  const perfRows = (field: "ratingAll" | "acsAll" | "adrAll" | "kastAll" | "hsPctAll" | "fkAll" | "fdAll" | "mprAll") =>
    mapStats.map((m) => ({ value: m[field], performanceAvailable: m.map.performanceAvailable }));

  const sumGated = (field: "twoK" | "threeK" | "fourK" | "fiveK" | "clutch1v1" | "clutch1v2" | "clutch1v3" | "clutch1v4" | "clutch1v5") => {
    const rows = mapStats.filter((m) => m.map.performanceAvailable);
    const mapsCounted = rows.length;
    if (mapsCounted === 0) return { value: null, available: false };
    const sum = rows.reduce((acc, m) => acc + (m[field] ?? 0), 0);
    return { value: sum, available: true };
  };

  const econRows = mapStats.map((m) => ({ value: m.econ, performanceAvailable: m.map.economyAvailable }));

  const kills = mapStats.reduce((acc, m) => acc + (m.killsAll ?? 0), 0);
  const deaths = mapStats.reduce((acc, m) => acc + (m.deathsAll ?? 0), 0);
  const assists = mapStats.reduce((acc, m) => acc + (m.assistsAll ?? 0), 0);

  // Agent pool: group by primary agent (agents[0] — the source's own
  // grain, effectively always populated: 72,836/72,956 rows). Win derived
  // from this map's score + which side this player's resolved team was on.
  const agentGroups = new Map<string, { maps: number; wins: number }>();
  for (const m of mapStats) {
    const agent = m.agents[0];
    if (!agent) continue;
    const g = agentGroups.get(agent) ?? { maps: 0, wins: 0 };
    g.maps += 1;
    const won =
      m.map.score0 !== null &&
      m.map.score1 !== null &&
      ((m.teamIdx === 0 && m.map.score0 > m.map.score1) || (m.teamIdx === 1 && m.map.score1 > m.map.score0));
    if (won) g.wins += 1;
    agentGroups.set(agent, g);
  }
  const totalMaps = mapStats.length;
  const agentPool = [...agentGroups.entries()]
    .map(([agent, g]) => ({
      agent,
      role: roleForAgent(agent),
      maps: g.maps,
      pickRate: totalMaps > 0 ? g.maps / totalMaps : 0,
      winRate: g.maps > 0 ? g.wins / g.maps : null,
    }))
    .sort((a, b) => b.maps - a.maps);

  const role = agentPool[0]?.role ?? null;

  return {
    id: player.id,
    handle: player.handle,
    country: player.country,
    role,
    currentTeam: latestStint
      ? { id: latestStint.team.id, name: latestStint.team.name, country: latestStint.team.country }
      : null,
    stats: {
      maps: mapStats.length,
      kills,
      deaths,
      assists,
      kd: deaths > 0 ? kills / deaths : kills,
      rating: gatedAverage(perfRows("ratingAll")),
      mpr: gatedAverage(perfRows("mprAll")),
      acs: gatedAverage(perfRows("acsAll")),
      adr: gatedAverage(perfRows("adrAll")),
      kast: gatedAverage(perfRows("kastAll")),
      hsPct: gatedAverage(perfRows("hsPctAll")),
      fk: gatedAverage(perfRows("fkAll")),
      fd: gatedAverage(perfRows("fdAll")),
      econ: gatedAverage(econRows),
      multikills: {
        twoK: sumGated("twoK"),
        threeK: sumGated("threeK"),
        fourK: sumGated("fourK"),
        fiveK: sumGated("fiveK"),
      },
      clutches: {
        v1: sumGated("clutch1v1"),
        v2: sumGated("clutch1v2"),
        v3: sumGated("clutch1v3"),
        v4: sumGated("clutch1v4"),
        v5: sumGated("clutch1v5"),
      },
    },
    agentPool,
    recentMatches: recentMatches.map((m) => ({
      matchId: m.matchId,
      event: m.event,
      date: m.utcTimestamp,
      opponent: m.opponentId ? { id: m.opponentId, name: m.opponentName } : null,
      score: { us: m.ourScore, them: m.theirScore },
      result: m.ourScore !== null && m.theirScore !== null ? (m.ourScore > m.theirScore ? "W" : "L") : null,
    })),
    glicko: {
      current: gated(player.currentGlickoRating, player.currentGlickoRating !== null),
      currentRd: gated(player.currentGlickoRD, player.currentGlickoRD !== null),
      updatedAt: player.glickoUpdatedAt,
      history: glickoHistory,
    },
  };
});

export type PlayerProfile = NonNullable<Awaited<ReturnType<typeof getPlayerProfile>>>;
