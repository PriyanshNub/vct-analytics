import type { Metadata } from "next";
import { NetworkView } from "@/components/network/network-view";
import { Page } from "@/components/shared/page";

export const metadata: Metadata = { title: "Network" };

export default function NetworkPage() {
  return (
    <Page
      title="The Network"
      description="Two players are linked if they've played the same map on the same team. This page ranks who sits closest to the middle of that web, and traces the chain between any two players."
    >
      <NetworkView />
    </Page>
  );
}
