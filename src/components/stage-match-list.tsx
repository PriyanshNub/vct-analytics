import { formatDate } from "@/lib/format";
import type { BracketMatch } from "@/lib/bracket";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

/** Plain chronological match list — used for non-bracket stages (Swiss,
 *  Group, Regular Season, ...) and as the fallback for bracket-shaped
 *  stages whose match data doesn't fit a clean layout (see BracketView's
 *  header comment / the approved plan's fallback-threshold rationale). */
export function StageMatchList({ matches }: { matches: (BracketMatch & { roundLabel?: string })[] }) {
  const groups = new Map<string, typeof matches>();
  for (const m of matches) {
    const key = m.roundLabel ?? "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(m);
  }

  return (
    <div className="space-y-6">
      {[...groups.entries()].map(([round, roundMatches]) => (
        <div key={round}>
          {round && <h3 className="mb-2 text-sm font-semibold text-muted-foreground">{round}</h3>}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Matchup</TableHead>
                <TableHead className="text-right">Score</TableHead>
                <TableHead className="text-right">Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {roundMatches.map((m) => (
                <TableRow key={m.id}>
                  <TableCell>
                    {m.team0Name ?? "TBD"} vs {m.team1Name ?? "TBD"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {m.score0 ?? "—"}-{m.score1 ?? "—"}
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground">{formatDate(m.utcTimestamp)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ))}
    </div>
  );
}
