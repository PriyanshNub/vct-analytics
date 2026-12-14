import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DownloadCardButton } from "@/components/shared/download-card-button";
import { Page } from "@/components/shared/page";
import { RecentMatches } from "@/components/shared/recent-matches";
import { MapWinRates } from "@/components/teams/map-win-rates";
import { TeamRoster } from "@/components/teams/team-roster";
import { Card, CardContent } from "@/components/ui/card";
import { countryFlag, formatNumber, formatPercent } from "@/lib/format";
import { parseId } from "@/server/params";
import { getTeamProfile } from "@/server/queries/team-profile";

type Props = { params: Promise<{ id: string }> };

async function loadTeam({ params }: Props) {
  const id = parseId((await params).id);
  return id === null ? null : getTeamProfile(id);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: (await loadTeam(props))?.name ?? "Team" };
}

export default async function TeamProfilePage(props: Props) {
  const team = await loadTeam(props);
  if (!team) notFound();

  const maps = team.mapWinRates.reduce((sum, r) => sum + r.played, 0);
  const wins = team.mapWinRates.reduce((sum, r) => sum + r.wins, 0);

  return (
    <Page>
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">
              {countryFlag(team.country)} {team.name}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatNumber(maps)} maps · {maps > 0 ? formatPercent(wins / maps) : "—"} map win rate
            </p>
          </div>
          <DownloadCardButton href={`/api/card/team/${team.id}`} filename={`${team.name}-card.png`} />
        </CardContent>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <TeamRoster roster={team.roster} />
        <RecentMatches matches={team.recentMatches} />
      </div>
      <MapWinRates rates={team.mapWinRates} />
    </Page>
  );
}
