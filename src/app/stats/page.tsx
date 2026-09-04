import type { Metadata } from "next";
import { StatsTable } from "@/components/stats-table";

export const metadata: Metadata = { title: "Player Stats" };

export default function StatsPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Player Stats</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          All tier 1 VCT maps · 2021–present · Click any column header to sort. Tabs change how counting
          stats display (totals / per map / per series / per round). ACS, ADR, KAST, Rating, and HS% are
          always per-map averages.
        </p>
      </div>
      <StatsTable />
    </div>
  );
}
