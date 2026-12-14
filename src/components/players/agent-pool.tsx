import { CardSection } from "@/components/shared/card-section";
import { DataTable, type Column } from "@/components/shared/data-table";
import { formatPercent } from "@/lib/format";
import type { PlayerProfile } from "@/server/queries/player-profile";

type Agent = PlayerProfile["agentPool"][number];

const COLUMNS: Column<Agent>[] = [
  { header: "Agent", cell: (a) => a.agent, className: "font-medium capitalize" },
  { header: "Role", cell: (a) => a.role ?? "—", className: "text-muted-foreground" },
  { header: "Maps", cell: (a) => a.maps, numeric: true },
  { header: "Pick%", cell: (a) => formatPercent(a.pickRate), numeric: true },
  { header: "Win%", cell: (a) => formatPercent(a.winRate), numeric: true },
];

export function AgentPool({ agents }: { agents: Agent[] }) {
  return (
    <CardSection title="Agent pool">
      <DataTable columns={COLUMNS} rows={agents} rowKey={(a) => a.agent} />
    </CardSection>
  );
}
