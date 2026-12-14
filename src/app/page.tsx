import { HomeView } from "@/components/home/home-view";
import { Page } from "@/components/shared/page";

export default function Home() {
  return (
    <Page title="All-Time Legacy Tracker" description="Career records across every tier 1 VCT pro match · 2021–present.">
      <HomeView />
    </Page>
  );
}
