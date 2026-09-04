import type { Metadata } from "next";
import { HeadToHeadView } from "@/components/head-to-head-view";

export const metadata: Metadata = { title: "Head-to-Head Stomps" };

export default function HeadToHeadPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Head-to-Head Stomps</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Cross-team matchups across all maps of a series where one player out-killed the other by 10 or
          more.
        </p>
      </div>
      <HeadToHeadView />
    </div>
  );
}
