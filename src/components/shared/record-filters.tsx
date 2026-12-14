"use client";

import { ClearablePills, FilterRow, ToggleGroup } from "@/components/shared/controls";
import { REGIONS, YEARS } from "@/lib/constants";

export type SortOrder = "most" | "fewest";

/** Year / region / sort panel. Single select per row, matching the API. */
export function RecordFilters({
  year,
  onYearChange,
  region,
  onRegionChange,
  sort,
}: {
  year: number | null;
  onYearChange: (year: number | null) => void;
  region: string | null;
  onRegionChange: (region: string | null) => void;
  /** Leave out if the page ranks some other way (Head-to-Head). */
  sort?: { value: SortOrder; onChange: (sort: SortOrder) => void; labels: [string, string] };
}) {
  return (
    <div className="space-y-3 rounded-md border p-4">
      <FilterRow label="Year">
        <ClearablePills options={YEARS} value={year} onChange={onYearChange} />
      </FilterRow>
      <FilterRow label="Region">
        <ClearablePills<string> options={REGIONS} value={region} onChange={onRegionChange} />
      </FilterRow>
      {sort && (
        <FilterRow label="Sort">
          <ToggleGroup
            options={[
              { value: "most", label: sort.labels[0] },
              { value: "fewest", label: sort.labels[1] },
            ]}
            value={sort.value}
            onChange={sort.onChange}
          />
        </FilterRow>
      )}
    </div>
  );
}
