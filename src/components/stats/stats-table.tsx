"use client";

import { useMemo, useState } from "react";
import { InlineControl, ToggleGroup } from "@/components/shared/controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { buildUrl, useApi } from "@/hooks/use-api";
import { formatNumber } from "@/lib/format";
import type { StatLine } from "@/server/queries/stats";
import { buildColumns } from "./columns";
import { Pagination } from "./pagination";
import { SortableTable } from "./sortable-table";
import { StatsFilterPanel } from "./stats-filter-panel";
import { useStatsFilters } from "./use-stats-filters";

const PAGE_SIZE = 100;

const VIEWS = [
  { value: "totals", label: "Totals" },
  { value: "per_map", label: "Per Map" },
  { value: "per_series", label: "Per Series" },
  { value: "per_round", label: "Per Round" },
] as const;

const STATSETS = [
  { value: "standard", label: "Standard" },
  { value: "multi_clutch", label: "Multi & Clutch" },
  { value: "advanced", label: "Advanced" },
] as const;

type Response = { players: StatLine[]; pagination: { total: number } };

/** The /stats page: filters -> URL -> fetch -> table. */
export function StatsTable() {
  const { filters, update, sortByColumn } = useStatsFilters();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { data, loading } = useApi<Response>(buildUrl("/api/stats", { ...filters, pageSize: PAGE_SIZE }));

  const { statset, show, page } = filters;
  const rows = useMemo(() => data?.players ?? [], [data]);
  const total = data?.pagination.total ?? null;
  const columns = useMemo(() => buildColumns(statset, show, (page - 1) * PAGE_SIZE), [statset, show, page]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-6">
        <InlineControl label="View">
          <ToggleGroup options={VIEWS} value={filters.view} onChange={(view) => update({ view })} />
        </InlineControl>
        <InlineControl label="Stats">
          <ToggleGroup options={STATSETS} value={statset} onChange={(statset) => update({ statset })} />
        </InlineControl>
        <InlineControl label="Min maps">
          <Input
            type="number"
            min={0}
            value={filters.minMaps}
            onChange={(e) => update({ minMaps: Number(e.target.value) || 0 })}
            className="w-20"
          />
        </InlineControl>
        {total !== null && (
          <span className="text-sm text-muted-foreground">
            {formatNumber(total)} {show}
          </span>
        )}
        <Button size="sm" variant="outline" className="ml-auto" onClick={() => setFiltersOpen((open) => !open)}>
          {filtersOpen ? "Hide filters" : "Show filters"}
        </Button>
      </div>

      {filtersOpen && <StatsFilterPanel filters={filters} update={update} />}

      <SortableTable
        rows={rows}
        columns={columns}
        sortBy={filters.sortBy}
        sortDir={filters.sortDir}
        onSort={sortByColumn}
        emptyMessage={loading ? undefined : "No players match these filters."}
      />

      {total !== null && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={(page) => update({ page })} />
      )}
    </div>
  );
}
