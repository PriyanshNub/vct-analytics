import type { Metadata } from "next";
import { getPlayersIndex } from "@/server/queries/players";
import { PlayersIndexView } from "@/components/players/players-index-view";
import { formatNumber } from "@/lib/format";
import { Page } from "@/components/shared/page";

export const revalidate = 3600; // static-ish list, refreshes hourly

export const metadata: Metadata = { title: "Players" };

export default async function PlayersPage() {
  // The A-Z page is one long list with anchor sections, not paginated —
  // matches the reference site. 1,226 players is small enough to fetch
  // in one query.
  const { players, total } = await getPlayersIndex({ pageSize: 5000 });

  return (
    <Page
      title="Players"
      description={<>Every player with a tier 1 VCT pro match since 2021 — {formatNumber(total)} players.</>}
    >
      <PlayersIndexView players={players} total={total} />
    </Page>
  );
}
