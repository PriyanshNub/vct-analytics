"use client";

import { useState } from "react";
import { InlineControl, ToggleGroup } from "@/components/shared/controls";
import { DataTable, rankColumn, type Column } from "@/components/shared/data-table";
import { SectionHeader } from "@/components/shared/page";
import { Input } from "@/components/ui/input";
import { buildUrl, useApi } from "@/hooks/use-api";
import { countryFlag, formatDecimal, formatNumber } from "@/lib/format";
import type { NemesisRecord } from "@/server/queries/nemesis";

type Show = "overperform" | "underperform";

const SHOWS = [
  { value: "overperform", label: "Overperform" },
  { value: "underperform", label: "Underperform" },
] as const;

const signed = (value: number, digits: number) => `${value >= 0 ? "+" : ""}${formatDecimal(value, digits)}`;

const COLUMNS: Column<NemesisRecord>[] = [
  rankColumn,
  { header: "Player", cell: (r) => `${countryFlag(r.player.country)} ${r.player.handle}`, className: "font-medium" },
  { header: "Opponent", cell: (r) => `${countryFlag(r.opponent.country)} ${r.opponent.name}` },
  { header: "Maps", cell: (r) => r.maps, numeric: true },
  { header: "Rtg vs", cell: (r) => formatDecimal(r.ratingVs, 2), numeric: true },
  { header: "Normal", cell: (r) => formatDecimal(r.normalRating, 2), numeric: true, className: "text-muted-foreground" },
  { header: "Δ Rtg", cell: (r) => signed(r.deltaRating, 2), numeric: true, className: "font-medium" },
  { header: "ACS vs", cell: (r) => formatDecimal(r.acsVs, 0), numeric: true },
  { header: "Δ ACS", cell: (r) => signed(r.deltaAcs, 0), numeric: true },
];

export function NemesisView() {
  const [show, setShow] = useState<Show>("overperform");
  const [minMaps, setMinMaps] = useState(10);
  const [search, setSearch] = useState("");
  const { data } = useApi<{ totalMatchups: number; records: NemesisRecord[] }>(
    buildUrl("/api/nemesis", { show, minMaps, search: search.trim(), limit: 50 }),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4 rounded-md border p-4">
        <InlineControl label="Show">
          <ToggleGroup options={SHOWS} value={show} onChange={setShow} />
        </InlineControl>
        <InlineControl label="Min maps">
          <Input
            type="number"
            min={1}
            value={minMaps}
            onChange={(e) => setMinMaps(Number(e.target.value) || 1)}
            className="w-20"
          />
        </InlineControl>
        <InlineControl label="Search">
          <Input
            placeholder="Type a player or team..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-xs"
          />
        </InlineControl>
      </div>

      <div>
        <SectionHeader
          title={show === "overperform" ? "Biggest Overperformers" : "Biggest Underperformers"}
          aside={data && `${formatNumber(data.totalMatchups)} matchups`}
        />
        <DataTable columns={COLUMNS} rows={data?.records ?? []} rowKey={(r) => `${r.player.id}-${r.opponent.id}`} />
      </div>
    </div>
  );
}
