/** A recent series from one side's point of view (player or team profile). */
export type RecentMatchRow = {
  matchId: string;
  event: string | null;
  utcTimestamp: Date | null;
  opponentId: number | null;
  opponentName: string | null;
  ourScore: number | null;
  theirScore: number | null;
};

export function toRecentMatch(m: RecentMatchRow) {
  return {
    matchId: m.matchId,
    event: m.event,
    date: m.utcTimestamp,
    opponent: m.opponentId ? { id: m.opponentId, name: m.opponentName } : null,
    score: { us: m.ourScore, them: m.theirScore },
    result: m.ourScore !== null && m.theirScore !== null ? (m.ourScore > m.theirScore ? "W" : "L") : null,
  };
}

export type RecentMatch = ReturnType<typeof toRecentMatch>;
