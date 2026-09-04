import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handleApiRoute, NotFoundError } from "@/lib/api-response";
import { parseParams, ValidationError } from "@/lib/validation";

const querySchema = z.object({
  from: z.coerce.number().int(),
  to: z.coerce.number().int(),
  era: z.enum(["all", "2023+"]).default("all"),
});

/**
 * Live BFS shortest-path between two players — unlike the leaderboard
 * (/api/network), this doesn't reuse the precomputed NetworkStats table,
 * since an arbitrary from/to pair needs the full adjacency list, not just
 * per-player aggregate stats. Cheap enough at this graph size (~1,200
 * nodes) to do per-request rather than precomputing every pair.
 */
export async function GET(req: NextRequest) {
  return handleApiRoute(async () => {
    const { from, to, era } = parseParams(querySchema, req.nextUrl.searchParams);
    if (from === to) throw new ValidationError("from and to must be different players");

    const eraFilter = era === "2023+" ? `AND m."utcTimestamp" >= '2023-01-01'` : "";
    const groups = await prisma.$queryRawUnsafe<
      { matchId: string; teamIdx: number; players: number[] }[]
    >(`
      SELECT pm."matchId", pm."teamIdx", array_agg(pm."playerId") AS players
      FROM player_map pm
      JOIN matches m ON pm."matchId" = m.id
      WHERE pm."teamId" IS NOT NULL ${eraFilter}
      GROUP BY pm."matchId", pm."gameId", pm."teamIdx"
    `);

    const adjacency = new Map<number, Map<number, { matchId: string }>>();
    for (const g of groups) {
      for (let i = 0; i < g.players.length; i++) {
        for (let j = i + 1; j < g.players.length; j++) {
          const [a, b] = [g.players[i], g.players[j]];
          if (!adjacency.has(a)) adjacency.set(a, new Map());
          if (!adjacency.has(b)) adjacency.set(b, new Map());
          adjacency.get(a)!.set(b, { matchId: g.matchId });
          adjacency.get(b)!.set(a, { matchId: g.matchId });
        }
      }
    }

    if (!adjacency.has(from)) throw new NotFoundError(`Player ${from} has no teammate connections in this era`);
    if (!adjacency.has(to)) throw new NotFoundError(`Player ${to} has no teammate connections in this era`);

    // BFS with parent pointers to reconstruct the path.
    const parent = new Map<number, number>();
    const visited = new Set<number>([from]);
    const queue = [from];
    let head = 0;
    let found = from === to;
    while (head < queue.length && !found) {
      const cur = queue[head++];
      for (const next of adjacency.get(cur)?.keys() ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          parent.set(next, cur);
          queue.push(next);
          if (next === to) {
            found = true;
            break;
          }
        }
      }
    }

    if (!visited.has(to)) {
      return NextResponse.json({ connected: false, path: [] });
    }

    const chain: number[] = [to];
    let cur = to;
    while (cur !== from) {
      cur = parent.get(cur)!;
      chain.push(cur);
    }
    chain.reverse();

    const players = await prisma.player.findMany({
      where: { id: { in: chain } },
      select: { id: true, handle: true, country: true },
    });
    const byId = new Map(players.map((p) => [p.id, p]));

    const path = chain.map((id, i) => {
      const nextId = chain[i + 1];
      const matchId = nextId !== undefined ? adjacency.get(id)?.get(nextId)?.matchId : null;
      return { ...byId.get(id), sharedMatchIdWithNext: matchId ?? null };
    });

    return NextResponse.json({ connected: true, hops: chain.length - 1, path });
  });
}
