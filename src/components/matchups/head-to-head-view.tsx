"use client";

import { useState } from "react";
import { InlineControl, ToggleGroup } from "@/components/shared/controls";
import { DataTable, rankColumn, type Column } from "@/components/shared/data-table";
import { SectionHeader } from "@/components/shared/page";
import { RecordFilters } from "@/components/shared/record-filters";
import { buildUrl, useApi } from "@/hooks/use-api";
import { countryFlag, formatDate, formatDecimal, formatNumber } from "@/lib/format";
import type { Differential, StompCount } from "@/server/queries/head-to-head";

type Tab = "differentials" | "most_stomps" | "most_stomped";
type Response = { tab: Tab; totalStomps: number; records: (Differential | StompCount)[] };

const TABS = [
  { value: "differentials", label: "Biggest Differentials" },
  { value: "most_stomps", label: "Most Stomps" },
  { value: "most_stomped", label: "Most Stomped" },
] as const;

const MODES = [
  { value: "series", label: "Series" },
  { value: "map", label: "Map" },
] as const;

const RANKINGS = [
  { value: "diff", label: "Kill diff" },
  { value: "per_round", label: "Per round" },
] as const;

const DIFFERENTIAL_COLUMNS: Column<Differential>[] = [
  rankColumn,
  { header: "Killer", cell: (r) => `${countryFlag(r.killer.country)} ${r.killer.handle}`, className: "font-medium" },
  { header: "Victim", cell: (r) => `${countryFlag(r.victim.country)} ${r.victim.handle}` },
  { header: "K For", cell: (r) => r.kFor, numeric: true },
  { header: "K Agst", cell: (r) => r.kAgainst, numeric: true },
  { header: "Diff", cell: (r) => r.diff, numeric: true, className: "font-medium" },
  { header: "Diff/Rd", cell: (r) => formatDecimal(r.diffPerRound, 2), numeric: true },
  { header: "Matchup", cell: (r) => r.matchup, className: "text-muted-foreground" },
  { header: "Event", cell: (r) => r.event, className: "text-muted-foreground" },
  { header: "Date", cell: (r) => formatDate(r.date), numeric: true, className: "text-muted-foreground" },
];

const countColumns = (header: string): Column<StompCount>[] => [
  rankColumn,
  { header: "Player", cell: (r) => `${countryFlag(r.country)} ${r.handle}`, className: "font-medium" },
  { header, cell: (r) => r.count, numeric: true },
];

export function HeadToHeadView() {
  const [tab, setTab] = useState<Tab>("differentials");
  const [mode, setMode] = useState<"series" | "map">("series");
  const [rankBy, setRankBy] = useState<"diff" | "per_round">("diff");
  const [year, setYear] = useState<number | null>(null);
  const [region, setRegion] = useState<string | null>(null);
  const { data } = useApi<Response>(buildUrl("/api/head-to-head", { tab, mode, rankBy, year, region, limit: 50 }));

  // Each tab has a different row shape, so ignore data left over from another tab.
  const records = data?.tab === tab ? data.records : [];

  return (
    <div className="space-y-6">
      <ToggleGroup options={TABS} value={tab} onChange={setTab} size="default" />

      <div className="space-y-3 rounded-md border p-4">
        <InlineControl label="Mode">
          <ToggleGroup options={MODES} value={mode} onChange={setMode} />
        </InlineControl>
        {tab === "differentials" && (
          <InlineControl label="Rank by">
            <ToggleGroup options={RANKINGS} value={rankBy} onChange={setRankBy} />
          </InlineControl>
        )}
      </div>

      <RecordFilters year={year} onYearChange={setYear} region={region} onRegionChange={setRegion} />

      <div>
        <SectionHeader
          title={TABS.find((t) => t.value === tab)?.label}
          aside={data && `${formatNumber(data.totalStomps)} stomps`}
        />
        {tab === "differentials" ? (
          <DataTable
            columns={DIFFERENTIAL_COLUMNS}
            rows={records as Differential[]}
            rowKey={(r) => `${r.matchId}-${r.gameId ?? ""}-${r.killer.id}-${r.victim.id}`}
          />
        ) : (
          <DataTable
            columns={countColumns(tab === "most_stomps" ? "Stomps" : "Times Stomped")}
            rows={records as StompCount[]}
            rowKey={(r) => r.id}
          />
        )}
      </div>
    </div>
  );
}
