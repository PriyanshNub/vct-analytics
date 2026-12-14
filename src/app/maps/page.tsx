import type { Metadata } from "next";
import { MapRecordsView } from "@/components/records/map-records-view";
import { Page } from "@/components/shared/page";

export const metadata: Metadata = { title: "Map Records" };

export default function MapsPage() {
  return (
    <Page
      title="Map Records"
      description="Map and series length extremes across every VCT pro match, plus each team's per-map win rate. Most/fewest kills moved to Kill Records."
    >
      <MapRecordsView />
    </Page>
  );
}
