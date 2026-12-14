"use client";

import { useState } from "react";
import { ToggleGroup } from "@/components/shared/controls";
import { DataTable, rankColumn, type Column } from "@/components/shared/data-table";
import { SectionHeader } from "@/components/shared/page";
import { RecordFilters, type SortOrder } from "@/components/shared/record-filters";
import { buildUrl, useApi } from "@/hooks/use-api";
import { formatDate } from "@/lib/format";
import type { KillRecord } from "@/server/queries/kill-records";

type Scope = "map" | "series";

const SCOPES = [
  { value: "map", label: "Most Kills · Map" },
  { value: "series", label: "Most Kills · Series" },
] as const;

function columnsFor(scope: Scope): Column<KillRecord>[] {
  const isMap = scope === "map";
  return [
    rankColumn,
    { header: "Player", cell: (r) => r.player.handle, className: "font-medium" },
    { header: "K", cell: (r) => r.kills, numeric: true },
    { header: "D", cell: (r) => r.deaths, numeric: true },
    ...(isMap ? [{ header: "Map", cell: (r: KillRecord) => r.mapName }] : []),
    { header: "Matchup", cell: (r) => `${r.team?.name ?? ""} ${isMap ? `vs ${r.opponent}` : ""}` },
    { header: "Event", cell: (r) => r.event, className: "text-muted-foreground" },
    { header: "Date", cell: (r) => formatDate(r.date), numeric: true, className: "text-muted-foreground" },
  ];
}

export function KillRecordsView() {
  const [scope, setScope] = useState<Scope>("map");
  const [year, setYear] = useState<number | null>(null);
  const [region, setRegion] = useState<string | null>(null);
  const [sort, setSort] = useState<SortOrder>("most");
  const { data, loading } = useApi<{ records: KillRecord[] }>(
    buildUrl("/api/records/kills", { scope, sort, year, region, limit: 50 }),
  );

  return (
    <div className="space-y-6">
      <ToggleGroup options={SCOPES} value={scope} onChange={setScope} size="default" />

      <RecordFilters
        year={year}
        onYearChange={setYear}
        region={region}
        onRegionChange={setRegion}
        sort={{ value: sort, onChange: setSort, labels: ["Most", "Fewest"] }}
      />

      <div>
        <SectionHeader title={scope === "map" ? "Most Kills in a Map" : "Most Kills in a Series"} />
        <DataTable
          columns={columnsFor(scope)}
          rows={data?.records ?? []}
          rowKey={(r, i) => `${r.matchId}-${r.player.id}-${i}`}
          emptyMessage={loading ? undefined : "No matches for these filters."}
        />
      </div>
    </div>
  );
}
