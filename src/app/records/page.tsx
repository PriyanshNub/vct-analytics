import type { Metadata } from "next";
import { KillRecordsView } from "@/components/records/kill-records-view";
import { Page } from "@/components/shared/page";

export const metadata: Metadata = { title: "Kill Records" };

export default function RecordsPage() {
  return (
    <Page title="Kill Records" description="Single-map and single-series kill extremes across every VCT pro match.">
      <KillRecordsView />
    </Page>
  );
}
