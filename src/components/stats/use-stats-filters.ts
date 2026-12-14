"use client";

import { useState } from "react";
import type { Role } from "@/lib/agent-roles";

export type StatsFilters = {
  view: "totals" | "per_map" | "per_series" | "per_round";
  statset: "standard" | "multi_clutch" | "advanced";
  show: "players" | "teams";
  side: "both" | "atk" | "def";
  minMaps: number;
  sortBy: string;
  sortDir: "asc" | "desc";
  year: number | null;
  region: string | null;
  role: Role | null;
  agent: string | null;
  active: boolean;
  page: number;
};

const DEFAULTS: StatsFilters = {
  view: "totals",
  statset: "standard",
  show: "players",
  side: "both",
  minMaps: 50,
  sortBy: "glickoRating",
  sortDir: "desc",
  year: null,
  region: null,
  role: null,
  agent: null,
  active: false,
  page: 1,
};

const MULTI_CLUTCH_SORTS = ["maps", "twoK", "threeK", "fourK", "fiveK", "glickoRating"];

/** Keeps sortBy valid for what is on screen, so the API never gets a sort it
 *  would reject. */
function validSort(next: StatsFilters, previous: StatsFilters): string {
  let { sortBy } = next;
  if (next.statset !== previous.statset) {
    if (next.statset === "multi_clutch" && !MULTI_CLUTCH_SORTS.includes(sortBy)) sortBy = "twoK";
    else if (next.statset !== "multi_clutch" && sortBy === "twoK") sortBy = "glickoRating";
  }
  // Teams have no Glicko rating.
  return next.show === "teams" && sortBy === "glickoRating" ? "rating" : sortBy;
}

/** All of the /stats page's state, in one object. */
export function useStatsFilters() {
  const [filters, setFilters] = useState(DEFAULTS);

  /** Changing any filter goes back to page 1, since the results shrink or move. */
  function update(changes: Partial<StatsFilters>) {
    setFilters((previous) => {
      const next = { ...previous, page: 1, ...changes };
      return { ...next, sortBy: validSort(next, previous) };
    });
  }

  /** Clicking the sorted column flips direction; a new column starts descending. */
  function sortByColumn(column: string) {
    update(
      filters.sortBy === column
        ? { sortDir: filters.sortDir === "desc" ? "asc" : "desc" }
        : { sortBy: column, sortDir: "desc" },
    );
  }

  return { filters, update, sortByColumn };
}
