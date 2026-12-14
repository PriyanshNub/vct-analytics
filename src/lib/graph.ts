// The teammate graph: players are nodes, and an edge means two players were
// on the same team in the same map. Pure functions, no database.

/** playerId -> (teammateId -> id of one match they shared) */
export type TeammateGraph = Map<number, Map<number, string>>;

export function buildTeammateGraph(lineups: { matchId: string; players: number[] }[]): TeammateGraph {
  const graph: TeammateGraph = new Map();
  const connect = (a: number, b: number, matchId: string) => {
    if (!graph.has(a)) graph.set(a, new Map());
    graph.get(a)!.set(b, matchId);
  };

  for (const { matchId, players } of lineups) {
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        connect(players[i], players[j], matchId);
        connect(players[j], players[i], matchId);
      }
    }
  }
  return graph;
}

/** Breadth-first search. Returns [from, ..., to], or null if unreachable.
 *  BFS visits nodes in order of distance, so the first path found is a
 *  shortest one. O(V + E). */
export function shortestPath(graph: TeammateGraph, from: number, to: number): number[] | null {
  const parent = new Map<number, number>();
  const queue = [from];

  // An index instead of queue.shift(), which would be O(n) per step.
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    if (current === to) break;
    for (const next of graph.get(current)?.keys() ?? []) {
      if (next !== from && !parent.has(next)) {
        parent.set(next, current);
        queue.push(next);
      }
    }
  }

  if (from !== to && !parent.has(to)) return null;

  // Walk the parent pointers back from the destination.
  const path = [to];
  while (path[0] !== from) path.unshift(parent.get(path[0])!);
  return path;
}
