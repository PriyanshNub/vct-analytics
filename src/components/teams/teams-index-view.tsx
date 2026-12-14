"use client";

import { AlphabeticalIndex } from "@/components/shared/alphabetical-index";
import type { Column } from "@/components/shared/data-table";
import { EntityLink } from "@/components/shared/entity-link";
import { StatCell } from "@/components/shared/stat-cell";
import { formatDate, formatDecimal, formatNumber } from "@/lib/format";
import type { TeamIndexRow } from "@/server/queries/teams";

const COLUMNS: Column<TeamIndexRow>[] = [
  {
    header: "Team",
    cell: (t) => <EntityLink kind="teams" id={t.id} name={t.name} country={t.country} className="font-medium" />,
  },
  { header: "Record", cell: (t) => `${t.wins}–${t.losses}`, numeric: true },
  { header: "Maps", cell: (t) => formatNumber(t.maps), numeric: true },
  { header: "K/D", cell: (t) => formatDecimal(t.kd), numeric: true },
  { header: "Rating", cell: (t) => <StatCell stat={t.rating} format={(v) => formatDecimal(v)} />, numeric: true },
  { header: "Last played", cell: (t) => formatDate(t.lastPlayed), numeric: true, className: "text-muted-foreground" },
];

export function TeamsIndexView({ teams, total }: { teams: TeamIndexRow[]; total: number }) {
  return <AlphabeticalIndex items={teams} total={total} noun="teams" nameOf={(t) => t.name} columns={COLUMNS} />;
}
