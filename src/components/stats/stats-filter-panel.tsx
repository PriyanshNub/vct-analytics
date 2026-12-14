"use client";

import { ClearablePills, FilterRow, Pill, ToggleGroup } from "@/components/shared/controls";
import { AGENT_ROLES, ROLES, type Role } from "@/lib/agent-roles";
import { REGIONS, YEARS } from "@/lib/constants";
import type { StatsFilters } from "./use-stats-filters";

const AGENTS = Object.keys(AGENT_ROLES).sort();

const SHOWS = [
  { value: "players", label: "Players" },
  { value: "teams", label: "Teams" },
] as const;

const SIDES = [
  { value: "both", label: "Both" },
  { value: "atk", label: "Attack" },
  { value: "def", label: "Defense" },
] as const;

/** The collapsible filters under "Show filters". */
export function StatsFilterPanel({
  filters,
  update,
}: {
  filters: StatsFilters;
  update: (changes: Partial<StatsFilters>) => void;
}) {
  return (
    <div className="space-y-3 rounded-md border p-4">
      <FilterRow label="Show">
        <ToggleGroup options={SHOWS} value={filters.show} onChange={(show) => update({ show })} />
        <span className="mx-2 h-4 w-px bg-border" />
        <Pill active={filters.active} onClick={() => update({ active: !filters.active })}>
          Active (last 12 mo)
        </Pill>
      </FilterRow>
      <FilterRow label="Season">
        <ClearablePills options={YEARS} value={filters.year} onChange={(year) => update({ year })} />
      </FilterRow>
      <FilterRow label="Region">
        <ClearablePills<string> options={REGIONS} value={filters.region} onChange={(region) => update({ region })} />
      </FilterRow>
      <FilterRow label="Role">
        <ClearablePills<Role> options={ROLES} value={filters.role} onChange={(role) => update({ role })} />
      </FilterRow>
      <FilterRow label="Agent">
        <select
          value={filters.agent ?? ""}
          onChange={(e) => update({ agent: e.target.value || null })}
          className="h-8 rounded-md border bg-background px-2 text-sm capitalize"
        >
          <option value="">All agents</option>
          {AGENTS.map((a) => (
            <option key={a} value={a} className="capitalize">
              {a}
            </option>
          ))}
        </select>
      </FilterRow>
      <FilterRow label="Side">
        <ToggleGroup options={SIDES} value={filters.side} onChange={(side) => update({ side })} />
      </FilterRow>
    </div>
  );
}
