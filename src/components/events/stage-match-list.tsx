import { formatDate } from "@/lib/format";
import type { BracketMatch } from "@/lib/bracket";
import { groupBy } from "@/lib/group-by";
import { DataTable, type Column } from "@/components/shared/data-table";

type Match = BracketMatch & { roundLabel?: string };

const COLUMNS: Column<Match>[] = [
  { header: "Matchup", cell: (m) => `${m.team0Name ?? "TBD"} vs ${m.team1Name ?? "TBD"}` },
  { header: "Score", cell: (m) => `${m.score0 ?? "—"}-${m.score1 ?? "—"}`, numeric: true },
  { header: "Date", cell: (m) => formatDate(m.utcTimestamp), numeric: true, className: "text-muted-foreground" },
];

/** Plain chronological match list — used for non-bracket stages (Swiss,
 *  Group, Regular Season, ...) and as the fallback for bracket-shaped
 *  stages whose match data doesn't fit a clean layout (see BracketView's
 *  header comment / the approved plan's fallback-threshold rationale). */
export function StageMatchList({ matches }: { matches: Match[] }) {
  const rounds = groupBy(matches, (m) => m.roundLabel ?? "");

  return (
    <div className="space-y-6">
      {[...rounds].map(([round, roundMatches]) => (
        <div key={round}>
          {round && <h3 className="mb-2 text-sm font-semibold text-muted-foreground">{round}</h3>}
          <DataTable columns={COLUMNS} rows={roundMatches} rowKey={(m) => m.id} />
        </div>
      ))}
    </div>
  );
}
