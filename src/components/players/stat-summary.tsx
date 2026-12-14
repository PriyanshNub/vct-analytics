import { StatCell } from "@/components/shared/stat-cell";
import { Card, CardContent } from "@/components/ui/card";
import { formatDecimal, formatSourcePercent } from "@/lib/format";
import type { PlayerProfile } from "@/server/queries/player-profile";

/** The row of headline numbers on a player profile. */
export function StatSummary({ stats }: { stats: PlayerProfile["stats"] }) {
  const decimals = (digits: number) => (v: number) => formatDecimal(v, digits);
  const cards = [
    { label: "Rating", stat: stats.rating, format: decimals(2) },
    { label: "ACS", stat: stats.acs, format: decimals(1) },
    { label: "ADR", stat: stats.adr, format: decimals(1) },
    { label: "KAST", stat: stats.kast, format: formatSourcePercent },
    { label: "HS%", stat: stats.hsPct, format: formatSourcePercent },
    { label: "K/D", stat: { value: stats.kd, available: true }, format: decimals(2) },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
      {cards.map(({ label, stat, format }) => (
        <Card key={label}>
          <CardContent className="pt-4">
            <div className="text-xs uppercase text-muted-foreground">{label}</div>
            <div className="text-xl font-bold tabular-nums">
              <StatCell stat={stat} format={format} />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
