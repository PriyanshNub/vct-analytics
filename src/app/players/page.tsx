import type { Metadata } from "next";
import { getPlayersIndex } from "@/lib/queries/players";
import { PlayersIndexView } from "@/components/players-index-view";
import { formatNumber } from "@/lib/format";

export const revalidate = 3600; // static-ish list, refreshes hourly

export const metadata: Metadata = { title: "Players" };

export default async function PlayersPage() {
  // The A-Z page is one long list with anchor sections, not paginated —
  // matches the reference site. 1,226 players is small enough to fetch
  // in one query.
  const { players, total } = await getPlayersIndex({ pageSize: 5000 });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Players</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Every player with a tier 1 VCT pro match since 2021 — {formatNumber(total)} players.
        </p>
      </div>

      <PlayersIndexView players={players} total={total} />
    </div>
  );
}
