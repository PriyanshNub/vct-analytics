/**
 * Reconstructs tournament bracket structure from matches.seriesStage /
 * seriesRound — free-text fields with no explicit "advances to" pointer.
 * See PLANNING.md §5 and the approved plan for the investigation behind
 * this design (verified against real data, not assumed):
 *
 *  - seriesRound uses a consistent vocabulary (~24 raw variants) that
 *    collapses cleanly into a small canonical set via normalizeRound().
 *  - Bracket *connections* (which match feeds which) are NOT parseable
 *    from labels alone (4 quarterfinal matches, ambiguous which feeds
 *    which semifinal) — instead inferred from team progression: a team's
 *    chronologically next match within the same bracket stage IS the
 *    match it advanced/dropped into. Verified against a real double-elim
 *    event and it reconstructs both the upper and lower bracket paths
 *    correctly, without hardcoding elimination format at all.
 */

export type BracketSide = "upper" | "lower" | null;
export type RoundType = "r1" | "r2" | "r3" | "r4" | "r5" | "qf" | "sf" | "final" | "grand_final" | "other";

export type NormalizedRound = {
  side: BracketSide;
  roundType: RoundType;
  /** Sort key across the whole bracket: upper rounds first (by round
   *  number), then lower rounds, then the grand final. Stages with no
   *  upper/lower distinction (single elimination) use side=null and sort
   *  purely by roundType. */
  order: number;
};

// Stage names that are never bracket-shaped, regardless of what their
// round labels look like — Swiss/group round labels ("Round 1", "Round 2
// (1-0)") would otherwise collide with the generic "Round N" bracket
// pattern below.
const NON_BRACKET_STAGE_PATTERN = /swiss|group stage|regular season|league play|round.?robin/i;

const ROUND_NUMBER_ORDER: Record<string, number> = { "1": 1, "2": 2, "3": 3, "4": 4, "5": 5 };

export function normalizeRound(label: string): NormalizedRound {
  const l = label.trim().toLowerCase();

  if (/^grand final/.test(l)) return { side: null, roundType: "grand_final", order: 1000 };

  const upperMatch = l.match(/^upper(?: bracket)? (final|semifinal|quarterfinal|round (\d))/);
  if (upperMatch) return { side: "upper", roundType: roundTypeFrom(upperMatch[1], upperMatch[2]), order: orderFor("upper", upperMatch[1], upperMatch[2]) };

  const lowerMatch = l.match(/^lower(?: bracket)? (final|semifinal|quarterfinal|round (\d))/);
  if (lowerMatch) return { side: "lower", roundType: roundTypeFrom(lowerMatch[1], lowerMatch[2]), order: orderFor("lower", lowerMatch[1], lowerMatch[2]) };

  // Single-elimination stages: no upper/lower prefix at all.
  if (/^quarterfinal/.test(l)) return { side: null, roundType: "qf", order: 100 };
  if (/^semifinal/.test(l)) return { side: null, roundType: "sf", order: 200 };
  if (/^final/.test(l)) return { side: null, roundType: "final", order: 300 };

  return { side: null, roundType: "other", order: 9999 };
}

function roundTypeFrom(kind: string, roundNum?: string): RoundType {
  if (kind === "final") return "final";
  if (kind === "semifinal") return "sf";
  if (kind === "quarterfinal") return "qf";
  return `r${roundNum}` as RoundType;
}

function orderFor(side: "upper" | "lower", kind: string, roundNum?: string): number {
  const base = side === "upper" ? 0 : 500;
  if (kind === "final") return base + 90;
  if (kind === "semifinal") return base + 80;
  if (kind === "quarterfinal") return base + 70;
  return base + (ROUND_NUMBER_ORDER[roundNum ?? ""] ?? 50);
}

/** Whether a stage should render as a bracket (connected columns) vs a
 *  plain chronological match list. Combines a stage-name exclusion list
 *  (Swiss/group formats are never brackets) with a recognized-label
 *  ratio (>=70% of matches must normalize to something other than
 *  "other") — matches the plan's documented fallback threshold. */
export function isBracketStage(stageName: string, roundLabels: string[]): boolean {
  if (NON_BRACKET_STAGE_PATTERN.test(stageName)) return false;
  if (roundLabels.length === 0) return false;
  const recognized = roundLabels.filter((l) => normalizeRound(l).roundType !== "other").length;
  return recognized / roundLabels.length >= 0.7;
}

export type BracketMatch = {
  id: string;
  utcTimestamp: string | Date | null;
  team0Id: number | null;
  team1Id: number | null;
  team0Name: string | null;
  team1Name: string | null;
  score0: number | null;
  score1: number | null;
  round: NormalizedRound;
};

export type BracketEdge = { from: string; to: string };

/** Infers "flows into" edges: for every team, sort their matches in this
 *  stage chronologically, link each consecutive pair. */
export function inferBracketEdges(matches: BracketMatch[]): BracketEdge[] {
  const byTeam = new Map<number, BracketMatch[]>();
  for (const m of matches) {
    for (const teamId of [m.team0Id, m.team1Id]) {
      if (teamId === null) continue;
      const list = byTeam.get(teamId) ?? [];
      list.push(m);
      byTeam.set(teamId, list);
    }
  }

  const edges: BracketEdge[] = [];
  const seen = new Set<string>();
  for (const teamMatches of byTeam.values()) {
    const sorted = [...teamMatches].sort((a, b) => {
      const ta = a.utcTimestamp ? new Date(a.utcTimestamp).getTime() : 0;
      const tb = b.utcTimestamp ? new Date(b.utcTimestamp).getTime() : 0;
      return ta - tb;
    });
    for (let i = 0; i < sorted.length - 1; i++) {
      const key = `${sorted[i].id}->${sorted[i + 1].id}`;
      if (!seen.has(key)) {
        seen.add(key);
        edges.push({ from: sorted[i].id, to: sorted[i + 1].id });
      }
    }
  }
  return edges;
}

/** Groups matches into bracket columns, each internally sorted by date. */
export function groupIntoColumns(matches: BracketMatch[]): { order: number; label: string; matches: BracketMatch[] }[] {
  const groups = new Map<number, { order: number; label: string; matches: BracketMatch[] }>();
  for (const m of matches) {
    const { order, side, roundType } = m.round;
    if (!groups.has(order)) {
      groups.set(order, { order, label: columnLabel(side, roundType), matches: [] });
    }
    groups.get(order)!.matches.push(m);
  }
  for (const g of groups.values()) {
    g.matches.sort((a, b) => {
      const ta = a.utcTimestamp ? new Date(a.utcTimestamp).getTime() : 0;
      const tb = b.utcTimestamp ? new Date(b.utcTimestamp).getTime() : 0;
      return ta - tb;
    });
  }
  return [...groups.values()].sort((a, b) => a.order - b.order);
}

function columnLabel(side: BracketSide, roundType: RoundType): string {
  if (roundType === "grand_final") return "Grand Final";
  const typeLabel: Record<string, string> = {
    final: "Final",
    sf: "Semifinals",
    qf: "Quarterfinals",
    r1: "Round 1",
    r2: "Round 2",
    r3: "Round 3",
    r4: "Round 4",
    r5: "Round 5",
  };
  const t = typeLabel[roundType] ?? roundType;
  if (!side) return t;
  return `${side === "upper" ? "Upper" : "Lower"} ${t}`;
}
