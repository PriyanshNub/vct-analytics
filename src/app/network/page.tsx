import type { Metadata } from "next";
import { NetworkView } from "@/components/network-view";

export const metadata: Metadata = { title: "Network" };

export default function NetworkPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">The Network</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Two players are linked if they&apos;ve played the same map on the same team. This page ranks
          who sits closest to the middle of that web, and traces the chain between any two players.
        </p>
      </div>
      <NetworkView />
    </div>
  );
}
