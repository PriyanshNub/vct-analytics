"use client";

import { FilterRow, Pill } from "@/components/filter-pill";

export const YEARS = [2021, 2022, 2023, 2024, 2025, 2026];
export const REGIONS = ["International", "Americas", "EMEA", "Pacific", "China"] as const;

/**
 * The YEAR/REGION/SORT filter panel shared by /maps and /records. Single
 * select per row (click again to clear back to "all") — matches the
 * single `year`/`region` query param our API accepts; there's no
 * multi-year/region filtering on the backend to support a multi-select UI
 * here.
 */
export function RecordFilters({
  year,
  onYearChange,
  region,
  onRegionChange,
  sort,
  onSortChange,
  sortLabels,
}: {
  year: number | null;
  onYearChange: (y: number | null) => void;
  region: string | null;
  onRegionChange: (r: string | null) => void;
  /** Omit (along with onSortChange/sortLabels) when the page has its own
   *  ranking toggle elsewhere — e.g. Head-to-Head's Rank By control. */
  sort?: "most" | "fewest";
  onSortChange?: (s: "most" | "fewest") => void;
  sortLabels?: [string, string];
}) {
  return (
    <div className="space-y-3 rounded-md border p-4">
      <FilterRow label="Year">
        {YEARS.map((y) => (
          <Pill key={y} active={year === y} onClick={() => onYearChange(year === y ? null : y)}>
            {y}
          </Pill>
        ))}
      </FilterRow>
      <FilterRow label="Region">
        {REGIONS.map((r) => (
          <Pill key={r} active={region === r} onClick={() => onRegionChange(region === r ? null : r)}>
            {r}
          </Pill>
        ))}
      </FilterRow>
      {sort && onSortChange && sortLabels && (
        <FilterRow label="Sort">
          <Pill active={sort === "most"} onClick={() => onSortChange("most")}>
            {sortLabels[0]}
          </Pill>
          <Pill active={sort === "fewest"} onClick={() => onSortChange("fewest")}>
            {sortLabels[1]}
          </Pill>
        </FilterRow>
      )}
    </div>
  );
}
