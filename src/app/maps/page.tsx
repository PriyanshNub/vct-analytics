import type { Metadata } from "next";
import { MapRecordsView } from "@/components/map-records-view";

export const metadata: Metadata = { title: "Map Records" };

export default function MapsPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Map Records</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Map and series length extremes across every VCT pro match, plus each team&apos;s per-map win
          rate. Most/fewest kills moved to Kill Records.
        </p>
      </div>
      <MapRecordsView />
    </div>
  );
}
