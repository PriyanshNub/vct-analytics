"use client";

import { useState } from "react";
import { ToggleGroup } from "@/components/shared/controls";
import { DataTable, rankColumn, type Column } from "@/components/shared/data-table";
import { SectionHeader } from "@/components/shared/page";
import { RecordFilters, type SortOrder } from "@/components/shared/record-filters";
import { buildUrl, useApi } from "@/hooks/use-api";
import { countryFlag, formatDate } from "@/lib/format";
import type { MapRecord } from "@/server/queries/map-records";

type MapType = "longest_map" | "longest_series" | "dominance";

const TYPES = [
  { value: "longest_map", label: "Longest Maps" },
  { value: "longest_series", label: "Longest Series" },
  { value: "dominance", label: "Map Dominance" },
] as const;

const SERIES_COLUMNS: Column<MapRecord>[] = [
  { header: "Rounds", cell: (r) => r.totalRounds, numeric: true },
  { header: "Maps", cell: (r) => r.mapCount, numeric: true },
];

const MAP_COLUMNS: Column<MapRecord>[] = [
  { header: "Score", cell: (r) => `${r.score?.team0}–${r.score?.team1}`, className: "tabular-nums font-medium" },
  { header: "Rds", cell: (r) => r.rounds, numeric: true },
  { header: "Map", cell: (r) => r.mapName },
];

const OVERTIME_COLUMN: Column<MapRecord> = {
  header: "OT",
  cell: (r) => (r.overtimeRounds ? `+${r.overtimeRounds}` : ""),
  numeric: true,
};

function columnsFor(type: MapType): Column<MapRecord>[] {
  const details = {
    longest_map: [...MAP_COLUMNS, OVERTIME_COLUMN],
    longest_series: SERIES_COLUMNS,
    dominance: MAP_COLUMNS,
  }[type];

  return [
    rankColumn,
    ...details,
    {
      header: "Matchup",
      cell: (r) => `${countryFlag(r.team0Country)} ${r.team0} vs ${countryFlag(r.team1Country)} ${r.team1}`,
    },
    { header: "Event", cell: (r) => r.event, className: "text-muted-foreground" },
    { header: "Date", cell: (r) => formatDate(r.date), numeric: true, className: "text-muted-foreground" },
  ];
}

export function MapRecordsView() {
  const [type, setType] = useState<MapType>("longest_map");
  const [year, setYear] = useState<number | null>(null);
  const [region, setRegion] = useState<string | null>(null);
  const [sort, setSort] = useState<SortOrder>("most");
  const { data, loading } = useApi<{ records: MapRecord[] }>(
    buildUrl("/api/records/maps", { type, sort, year, region, limit: 50 }),
  );

  return (
    <div className="space-y-6">
      <ToggleGroup options={TYPES} value={type} onChange={setType} size="default" />

      <RecordFilters
        year={year}
        onYearChange={setYear}
        region={region}
        onRegionChange={setRegion}
        sort={{ value: sort, onChange: setSort, labels: ["Longest / Most", "Shortest / Fewest"] }}
      />

      <div>
        <SectionHeader title={TYPES.find((t) => t.value === type)?.label} />
        <DataTable
          columns={columnsFor(type)}
          rows={data?.records ?? []}
          rowKey={(r) => r.matchId + (r.gameId ?? "")}
          emptyMessage={loading ? undefined : "No matches for these filters."}
        />
      </div>
    </div>
  );
}
