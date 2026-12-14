import type { Metadata } from "next";
import { NemesisView } from "@/components/matchups/nemesis-view";
import { Page } from "@/components/shared/page";

export const metadata: Metadata = { title: "Nemesis" };

export default function NemesisPage() {
  return (
    <Page
      title="Nemesis"
      description="Players who raise their game against one particular team — where someone's per-map rating jumps well above their normal level. A player's nemesis is the team they feast on."
    >
      <NemesisView />
    </Page>
  );
}
