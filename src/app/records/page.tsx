import type { Metadata } from "next";
import { KillRecordsView } from "@/components/kill-records-view";

export const metadata: Metadata = { title: "Kill Records" };

export default function RecordsPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Kill Records</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Single-map and single-series kill extremes across every VCT pro match.
        </p>
      </div>
      <KillRecordsView />
    </div>
  );
}
