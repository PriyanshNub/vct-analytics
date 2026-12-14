import { CardSection } from "@/components/shared/card-section";
import { DataTable, type Column } from "@/components/shared/data-table";
import { EntityLink } from "@/components/shared/entity-link";
import { formatDate } from "@/lib/format";
import type { TeamProfile } from "@/server/queries/team-profile";

type Member = TeamProfile["roster"][number];

const COLUMNS: Column<Member>[] = [
  {
    header: "Player",
    cell: (m) => <EntityLink kind="players" id={m.playerId} name={m.handle} country={m.country} className="font-medium" />,
  },
  { header: "Since", cell: (m) => formatDate(m.since), numeric: true, className: "text-muted-foreground" },
  { header: "Maps", cell: (m) => m.mapsPlayed, numeric: true },
];

export function TeamRoster({ roster }: { roster: Member[] }) {
  return (
    <CardSection title="Roster">
      <p className="mb-3 text-xs text-muted-foreground">
        Most recent resolved team per player — a player with no later stint elsewhere still shows here even if inactive
        (no explicit active/inactive flag in the source data).
      </p>
      <DataTable columns={COLUMNS} rows={roster} rowKey={(m) => m.playerId} />
    </CardSection>
  );
}
