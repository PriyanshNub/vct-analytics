"use client";

import { useState } from "react";
import Link from "next/link";
import { PathFinder } from "@/components/network/path-finder";
import { InlineControl, ToggleGroup } from "@/components/shared/controls";
import { DataTable, rankColumn, type Column } from "@/components/shared/data-table";
import { SectionHeader } from "@/components/shared/page";
import { Badge } from "@/components/ui/badge";
import { buildUrl, useApi } from "@/hooks/use-api";
import { countryFlag, formatDecimal, formatNumber } from "@/lib/format";

type Era = "all" | "2023+";

type Row = {
  id: number;
  handle: string;
  country: string | null;
  avgHops: number;
  maxHops: number;
  teams: { id: number; name: string; country: string | null }[];
};

const ERAS = [
  { value: "all", label: "All time" },
  { value: "2023+", label: "'23+" },
] as const;

const COLUMNS: Column<Row>[] = [
  rankColumn,
  { header: "Player", cell: (r) => `${countryFlag(r.country)} ${r.handle}`, className: "font-medium" },
  { header: "Hops", cell: (r) => formatDecimal(r.avgHops), numeric: true },
  { header: "Max", cell: (r) => r.maxHops, numeric: true },
  {
    header: "Teams",
    cell: (r) => (
      <div className="flex flex-wrap items-center gap-1">
        {r.teams.map((t) => (
          <Link key={t.id} href={`/teams/${t.id}`}>
            <Badge variant="secondary" className="font-normal hover:bg-accent">
              {countryFlag(t.country)} {t.name}
            </Badge>
          </Link>
        ))}
      </div>
    ),
  },
];

export function NetworkView() {
  const [era, setEra] = useState<Era>("all");
  const { data } = useApi<{ componentSize: number | null; players: Row[] }>(
    buildUrl("/api/network", { era, limit: 25 }),
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4 rounded-md border p-4">
        <InlineControl label="Era">
          <ToggleGroup options={ERAS} value={era} onChange={setEra} />
        </InlineControl>
        {data?.componentSize != null && (
          <span className="text-sm text-muted-foreground">{formatNumber(data.componentSize)} players, all seasons</span>
        )}
      </div>

      <PathFinder era={era} />

      <div>
        <SectionHeader title="Closest to everyone" />
        <DataTable columns={COLUMNS} rows={data?.players ?? []} rowKey={(r) => r.id} />
      </div>
    </div>
  );
}
