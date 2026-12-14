import { CardSection } from "@/components/shared/card-section";
import { DataTable, type Column } from "@/components/shared/data-table";
import { formatPercent } from "@/lib/format";
import type { TeamProfile } from "@/server/queries/team-profile";

type MapRate = TeamProfile["mapWinRates"][number];

const COLUMNS: Column<MapRate>[] = [
  { header: "Map", cell: (r) => r.mapName, className: "font-medium" },
  { header: "Played", cell: (r) => r.played, numeric: true },
  { header: "Wins", cell: (r) => r.wins, numeric: true },
  { header: "Win rate", cell: (r) => (r.winRate !== null ? formatPercent(r.winRate) : "—"), numeric: true },
];

export function MapWinRates({ rates }: { rates: MapRate[] }) {
  return (
    <CardSection title="Map win rates">
      <DataTable columns={COLUMNS} rows={rates} rowKey={(r) => r.mapName ?? "unknown"} />
    </CardSection>
  );
}
