import type { Metadata } from "next";
import { HeadToHeadView } from "@/components/matchups/head-to-head-view";
import { Page } from "@/components/shared/page";

export const metadata: Metadata = { title: "Head-to-Head Stomps" };

export default function HeadToHeadPage() {
  return (
    <Page
      title="Head-to-Head Stomps"
      description="Cross-team matchups across all maps of a series where one player out-killed the other by 10 or more."
    >
      <HeadToHeadView />
    </Page>
  );
}
