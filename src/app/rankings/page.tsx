import type { Metadata } from "next";
import { RankingsView } from "@/components/teams/rankings-view";
import { Page } from "@/components/shared/page";

export const metadata: Metadata = { title: "Rankings" };

export default function RankingsPage() {
  return (
    <Page title="Team Rankings" description="Top 10 teams by rating in each region — minimum 10 maps played.">
      <RankingsView />
    </Page>
  );
}
