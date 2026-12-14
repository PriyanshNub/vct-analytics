import type { Metadata } from "next";
import { StatsTable } from "@/components/stats/stats-table";
import { Page } from "@/components/shared/page";

export const metadata: Metadata = { title: "Player Stats" };

export default function StatsPage() {
  return (
    <Page
      title="Player Stats"
      description="All tier 1 VCT maps · 2021–present · Click any column header to sort. Tabs change how counting stats display (totals / per map / per series / per round). ACS, ADR, KAST, Rating, and HS% are always per-map averages."
    >
      <StatsTable />
    </Page>
  );
}
