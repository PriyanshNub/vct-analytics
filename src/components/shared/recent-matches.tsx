import Link from "next/link";
import { CardSection } from "@/components/shared/card-section";
import { DataTable, type Column } from "@/components/shared/data-table";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import type { RecentMatch } from "@/server/queries/recent-match";

/** Shown on both player and team profiles. */
export function RecentMatches({ matches, showResultLetter }: { matches: RecentMatch[]; showResultLetter?: boolean }) {
  const columns: Column<RecentMatch>[] = [
    {
      header: "Result",
      cell: (m) => (
        <Badge variant={m.result === "W" ? "default" : "destructive"}>
          {showResultLetter && `${m.result ?? "—"} `}
          {m.score.us}-{m.score.them}
        </Badge>
      ),
    },
    {
      header: "Opponent",
      cell: (m) =>
        m.opponent ? (
          <Link href={`/teams/${m.opponent.id}`} className="text-primary hover:underline">
            {m.opponent.name}
          </Link>
        ) : (
          "—"
        ),
    },
    { header: "Event", cell: (m) => m.event, className: "text-muted-foreground" },
    { header: "Date", cell: (m) => formatDate(m.date), className: "text-right text-muted-foreground" },
  ];

  return (
    <CardSection title="Recent matches">
      <DataTable columns={columns} rows={matches} rowKey={(m) => m.matchId} />
    </CardSection>
  );
}
