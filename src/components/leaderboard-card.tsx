import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { countryFlag } from "@/lib/format";

export type LeaderboardEntry = { id: number; name: string; country: string | null; value: number };

export function LeaderboardCard({
  title,
  caption,
  entries,
  show,
  format,
}: {
  title: string;
  caption: string;
  entries: LeaderboardEntry[];
  show: "players" | "teams";
  format: (v: number) => string;
}) {
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="text-xs font-bold uppercase tracking-wide">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1.5">
        {entries.length === 0 && <p className="text-sm text-muted-foreground">No data.</p>}
        {entries.map((e, i) => (
          <div key={e.id} className="flex items-center justify-between gap-2 text-sm">
            <div className="flex min-w-0 items-center gap-2">
              <span className="w-4 shrink-0 text-muted-foreground tabular-nums">{i + 1}.</span>
              <Link
                href={show === "players" ? `/players/${e.id}` : `/teams/${e.id}`}
                className="truncate font-medium text-primary hover:underline"
              >
                {show === "players" && `${countryFlag(e.country)} `}
                {e.name}
              </Link>
            </div>
            <span className="shrink-0 tabular-nums">{format(e.value)}</span>
          </div>
        ))}
        <p className="pt-1 text-xs text-muted-foreground">{caption}</p>
      </CardContent>
    </Card>
  );
}
