import type { Metadata } from "next";
import { RankingsView } from "@/components/rankings-view";

export const metadata: Metadata = { title: "Rankings" };

export default function RankingsPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Team Rankings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Top 10 teams by rating in each region — minimum 10 maps played.
        </p>
      </div>

      <RankingsView />
    </div>
  );
}
