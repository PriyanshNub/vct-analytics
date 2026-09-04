/**
 * The teammate connectivity graph (Layer for /network — not in the
 * original brief, added at explicit user request from a reference-site
 * screenshot).
 *
 * Two players are linked if they shared a team on the same map at least
 * once. This is NOT kill_matrix (which only records opposing-team pairs)
 * — it's derived from player_map, grouping by (matchId, gameId, teamIdx)
 * and connecting every pair of players within a group.
 *
 * Computed here, not per-request: an all-pairs shortest-path computation
 * over ~1,200 nodes is impractical to redo on every page load. Same
 * posture as compute-mpr.ts and the C++ Glicko-2 engine — a batch job
 * that precomputes and caches.
 *
 * Two eras are computed ("all" and "2023+") since the reference site's UI
 * toggles between them.
 *
 * Documented interpretation (the reference site shows the *result*, not
 * its algorithm — same situation as /api/stats' `view` semantics):
 *   - avgHops / maxHops: unweighted BFS shortest-path length, averaged /
 *     maxed over every other player in the same connected component.
 *   - weightedAvgHops: BFS-with-weights (Dijkstra, positive weights) where
 *     an edge's weight is 1 + 1/(maps shared together on that edge) — a
 *     thin, one-map connection costs more than a heavily-shared one, but
 *     every edge still costs at least ~1 (never below a hop). Revised
 *     after checking against the reference site's real numbers — see the
 *     comment above dijkstra() for what the first, naive version got
 *     wrong.
 *   - seriesCount: sum, across every direct teammate edge, of the number
 *     of distinct matches shared with that specific teammate — i.e. total
 *     edge-instances, not this player's own distinct-series count (which
 *     undercounts by roughly the average roster size, since one match
 *     contributes one edge per teammate, not one edge total). Reverse-
 *     engineered from two exact matches against the reference site's
 *     displayed values (62 own-series -> 248 shown, 46 -> 184 — both
 *     exactly 4x, consistent with ~4 teammates per full 5-player roster).
 *   - teammateCount: distinct direct teammates (graph degree). Reverse-
 *     engineered as exactly this (not distinct team organizations, the
 *     first guess) from an exact match against the reference site's "Tm"
 *     value for a real player.
 */

import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

type Era = "all" | "2023+";
const ERAS: Era[] = ["all", "2023+"];

type Adjacency = Map<number, Map<number, { sharedMaps: number; matches: Set<string> }>>;

async function loadTeamGroups(prisma: PrismaClient, era: Era) {
  const eraFilter = era === "2023+" ? `AND m."utcTimestamp" >= '2023-01-01'` : "";
  const rows = await prisma.$queryRawUnsafe<
    { matchId: string; gameId: string; teamIdx: number; players: number[] }[]
  >(`
    SELECT pm."matchId", pm."gameId", pm."teamIdx", array_agg(pm."playerId") AS players
    FROM player_map pm
    JOIN matches m ON pm."matchId" = m.id
    WHERE pm."teamId" IS NOT NULL ${eraFilter}
    GROUP BY pm."matchId", pm."gameId", pm."teamIdx"
  `);
  return rows;
}

function buildGraph(): { adjacency: Adjacency; link: (a: number, b: number, matchId: string) => void } {
  // adjacency[player] -> Map<otherPlayer, {sharedMaps, matches: Set<matchId>}>
  const adjacency: Adjacency = new Map();

  function link(a: number, b: number, matchId: string) {
    if (!adjacency.has(a)) adjacency.set(a, new Map());
    const nbrs = adjacency.get(a)!;
    if (!nbrs.has(b)) nbrs.set(b, { sharedMaps: 0, matches: new Set() });
    const e = nbrs.get(b)!;
    e.sharedMaps += 1;
    e.matches.add(matchId);
  }

  return { adjacency, link };
}

function bfsUnweighted(adjacency: Adjacency, start: number) {
  const dist = new Map<number, number>([[start, 0]]);
  const queue = [start];
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const d = dist.get(cur)!;
    for (const next of adjacency.get(cur)?.keys() ?? []) {
      if (!dist.has(next)) {
        dist.set(next, d + 1);
        queue.push(next);
      }
    }
  }
  return dist;
}

// Dijkstra over positive weights. weight = 1 + 1/sharedMaps: every edge
// costs at least 1 (like a hop), plus a penalty that shrinks as two
// players share more maps together — a thin, one-map connection costs
// noticeably more than ~1, a heavily-shared connection costs barely more
// than 1. (Revised after checking against the reference site's real
// numbers: its weighted average sits *above* the unweighted hop count for
// the same player, meaning its weighting penalizes thin edges rather than
// rewarding strong ones — the opposite of a naive 1/sharedMaps weight,
// which was tried first and produced values on a completely different,
// much smaller scale.)
function dijkstra(adjacency: Adjacency, start: number) {
  const dist = new Map<number, number>([[start, 0]]);
  const visited = new Set<number>();
  // Simple O(V^2) selection is fine at this graph size (~1,200 nodes per
  // component) — no need for a priority queue.
  while (true) {
    let cur = -1;
    let curDist = Infinity;
    for (const [node, d] of dist) {
      if (!visited.has(node) && d < curDist) {
        cur = node;
        curDist = d;
      }
    }
    if (cur === -1) break;
    visited.add(cur);
    for (const [next, edge] of adjacency.get(cur)?.entries() ?? []) {
      const weight = 1 + 1 / edge.sharedMaps;
      const nd = curDist + weight;
      if (!dist.has(next) || nd < dist.get(next)!) dist.set(next, nd);
    }
  }
  return dist;
}

async function main() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter });

  try {
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE network_stats RESTART IDENTITY`);

    for (const era of ERAS) {
      console.log(`\n=== Era: ${era} ===`);
      const groups = await loadTeamGroups(prisma, era);

      const { adjacency, link } = buildGraph();
      for (const g of groups) {
        for (let i = 0; i < g.players.length; i++) {
          for (let j = i + 1; j < g.players.length; j++) {
            link(g.players[i], g.players[j], g.matchId);
            link(g.players[j], g.players[i], g.matchId);
          }
        }
      }

      // Connected components (BFS over all nodes), take the largest.
      const allNodes = [...adjacency.keys()];
      const visited = new Set<number>();
      let largestComponent: number[] = [];
      for (const node of allNodes) {
        if (visited.has(node)) continue;
        const dist = bfsUnweighted(adjacency, node);
        for (const n of dist.keys()) visited.add(n);
        const component = [...dist.keys()];
        if (component.length > largestComponent.length) largestComponent = component;
      }

      console.log(
        `  ${allNodes.length} players in the graph, largest connected component: ${largestComponent.length} players`,
      );

      const rows: {
        playerId: number;
        era: string;
        avgHops: number;
        maxHops: number;
        weightedAvgHops: number;
        seriesCount: number;
        teammateCount: number;
        componentSize: number;
      }[] = [];

      for (const player of largestComponent) {
        const unweighted = bfsUnweighted(adjacency, player);
        const weighted = dijkstra(adjacency, player);
        const distances = [...unweighted.values()].filter((d) => d > 0);
        const weightedDistances = [...weighted.values()].filter((d) => d > 0);
        const avgHops = distances.reduce((a, b) => a + b, 0) / distances.length;
        const maxHops = Math.max(...distances);
        const weightedAvgHops = weightedDistances.reduce((a, b) => a + b, 0) / weightedDistances.length;

        rows.push({
          playerId: player,
          era,
          avgHops,
          maxHops,
          weightedAvgHops,
          seriesCount: [...(adjacency.get(player)?.values() ?? [])].reduce(
            (sum, e) => sum + e.matches.size,
            0,
          ),
          teammateCount: adjacency.get(player)?.size ?? 0,
          componentSize: largestComponent.length,
        });
      }

      const chunkSize = 500;
      for (let i = 0; i < rows.length; i += chunkSize) {
        await prisma.networkStats.createMany({ data: rows.slice(i, i + chunkSize) });
      }

      const top5 = [...rows].sort((a, b) => a.avgHops - b.avgHops).slice(0, 5);
      console.log(`  Top 5 by avgHops (closest to everyone):`);
      for (const r of top5) {
        console.log(
          `    player ${r.playerId}: avgHops=${r.avgHops.toFixed(2)} maxHops=${r.maxHops} weighted=${r.weightedAvgHops.toFixed(2)} series=${r.seriesCount} teammates=${r.teammateCount}`,
        );
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Network computation failed:", err);
  process.exitCode = 1;
});
