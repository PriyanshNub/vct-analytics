"use client";

import { AlphabeticalIndex } from "@/components/shared/alphabetical-index";
import type { Column } from "@/components/shared/data-table";
import { EntityLink } from "@/components/shared/entity-link";
import { StatCell } from "@/components/shared/stat-cell";
import { formatDate, formatDecimal, formatNumber } from "@/lib/format";
import type { PlayerIndexRow } from "@/server/queries/players";

const COLUMNS: Column<PlayerIndexRow>[] = [
  {
    header: "Player",
    cell: (p) => <EntityLink kind="players" id={p.id} name={p.handle} country={p.country} className="font-medium" />,
  },
  { header: "Maps", cell: (p) => formatNumber(p.maps), numeric: true },
  { header: "Rounds", cell: (p) => formatNumber(p.rounds), numeric: true },
  { header: "K/D", cell: (p) => formatDecimal(p.kd), numeric: true },
  { header: "Rating", cell: (p) => <StatCell stat={p.rating} format={(v) => formatDecimal(v)} />, numeric: true },
  { header: "Last played", cell: (p) => formatDate(p.lastPlayed), numeric: true, className: "text-muted-foreground" },
];

export function PlayersIndexView({ players, total }: { players: PlayerIndexRow[]; total: number }) {
  return (
    <AlphabeticalIndex
      items={players}
      total={total}
      noun="players"
      nameOf={(p) => p.handle}
      columns={COLUMNS}
    />
  );
}
