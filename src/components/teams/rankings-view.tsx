"use client";

import { DataTable, rankColumn, type Column } from "@/components/shared/data-table";
import { EntityLink } from "@/components/shared/entity-link";
import { SectionHeader } from "@/components/shared/page";
import { StatCell } from "@/components/shared/stat-cell";
import { buildUrl, useApi } from "@/hooks/use-api";
import { REGIONS } from "@/lib/constants";
import { formatDecimal, formatNumber } from "@/lib/format";
import type { StatLine } from "@/server/queries/stats";

const COLUMNS: Column<StatLine>[] = [
  rankColumn,
  {
    header: "Team",
    cell: (t) => <EntityLink kind="teams" id={t.id} name={t.handle} country={t.country} />,
    className: "font-medium",
  },
  { header: "Maps", cell: (t) => formatNumber(t.maps), numeric: true },
  { header: "K/D", cell: (t) => formatDecimal(t.kd), numeric: true },
  { header: "Rating", cell: (t) => <StatCell stat={t.rating} format={(v) => formatDecimal(v)} />, numeric: true },
];

/** The top 10 teams of one region, from the same API the stats page uses. */
function RegionRanking({ region }: { region: string }) {
  const { data, loading } = useApi<{ players: StatLine[] }>(
    buildUrl("/api/stats", { show: "teams", region, sortBy: "rating", sortDir: "desc", minMaps: 10, pageSize: 10 }),
  );

  return (
    <div>
      <SectionHeader title={region} />
      <DataTable
        columns={COLUMNS}
        rows={data?.players ?? []}
        rowKey={(t) => t.id}
        emptyMessage={loading ? undefined : "No qualifying teams in this region yet."}
      />
    </div>
  );
}

export function RankingsView() {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {REGIONS.map((region) => (
        <RegionRanking key={region} region={region} />
      ))}
    </div>
  );
}
