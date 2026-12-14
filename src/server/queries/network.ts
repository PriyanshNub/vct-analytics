import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { buildTeammateGraph, shortestPath } from "@/lib/graph";
import { prisma } from "@/server/db";
import { NotFoundError } from "@/server/http";
import { limitSchema, ValidationError } from "@/server/params";

const eraSchema = z.enum(["all", "2023+"]).default("all");

export const networkSchema = z.object({ era: eraSchema, limit: limitSchema(25) });

export const pathSchema = z.object({
  from: z.coerce.number().int(),
  to: z.coerce.number().int(),
  era: eraSchema,
});

type Team = { id: number; name: string; country: string | null };

/** Every org each of these players has been on, oldest first. */
async function getCareerTeams(playerIds: number[]): Promise<Map<number, Team[]>> {
  const stints = await prisma.playerTeamStint.findMany({
    where: { playerId: { in: playerIds } },
    orderBy: { startDate: "asc" },
    select: { playerId: true, team: { select: { id: true, name: true, country: true } } },
  });

  const teams = new Map<number, Team[]>();
  for (const { playerId, team } of stints) {
    const list = teams.get(playerId) ?? [];
    if (!list.some((t) => t.id === team.id)) list.push(team);
    teams.set(playerId, list);
  }
  return teams;
}

/** Players closest to everyone else. Reads the table precomputed by
 *  etl/compute-network.ts, because it needs a BFS from every player. */
export async function getNetworkLeaderboard({ era, limit }: z.infer<typeof networkSchema>) {
  const rows = await prisma.networkStats.findMany({
    where: { era },
    orderBy: { avgHops: "asc" },
    take: limit,
    include: { player: { select: { handle: true, country: true } } },
  });
  const teams = await getCareerTeams(rows.map((r) => r.playerId));

  return {
    era,
    componentSize: rows[0]?.componentSize ?? null,
    players: rows.map((r) => ({
      id: r.playerId,
      handle: r.player.handle,
      country: r.player.country,
      avgHops: r.avgHops,
      maxHops: r.maxHops,
      weightedAvgHops: r.weightedAvgHops,
      seriesCount: r.seriesCount,
      teammateCount: r.teammateCount,
      teams: teams.get(r.playerId) ?? [],
    })),
  };
}

/** Shortest teammate chain between two players, computed per request: one
 *  BFS over ~1,200 players is cheap, precomputing every pair is not. */
export async function getTeammatePath({ from, to, era }: z.infer<typeof pathSchema>) {
  if (from === to) throw new ValidationError("from and to must be different players");

  const eraFilter = era === "2023+" ? Prisma.sql`AND m."utcTimestamp" >= '2023-01-01'` : Prisma.empty;
  const lineups = await prisma.$queryRaw<{ matchId: string; players: number[] }[]>`
    SELECT pm."matchId", array_agg(pm."playerId") AS players
    FROM player_map pm
    JOIN matches m ON pm."matchId" = m.id
    WHERE pm."teamId" IS NOT NULL ${eraFilter}
    GROUP BY pm."matchId", pm."gameId", pm."teamIdx"
  `;

  const graph = buildTeammateGraph(lineups);
  for (const id of [from, to]) {
    if (!graph.has(id)) throw new NotFoundError(`Player ${id} has no teammate connections in this era`);
  }

  const chain = shortestPath(graph, from, to);
  if (!chain) return { connected: false, path: [] };

  const players = await prisma.player.findMany({
    where: { id: { in: chain } },
    select: { id: true, handle: true, country: true },
  });
  const byId = new Map(players.map((p) => [p.id, p]));

  return {
    connected: true,
    hops: chain.length - 1,
    path: chain.map((id, i) => ({
      ...byId.get(id)!,
      sharedMatchIdWithNext: graph.get(id)!.get(chain[i + 1]) ?? null,
    })),
  };
}
