import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AgentPool } from "@/components/players/agent-pool";
import { PlayerHeader } from "@/components/players/player-header";
import { RatingChart } from "@/components/players/rating-chart";
import { StatSummary } from "@/components/players/stat-summary";
import { CardSection } from "@/components/shared/card-section";
import { Page } from "@/components/shared/page";
import { RecentMatches } from "@/components/shared/recent-matches";
import { parseId } from "@/server/params";
import { getPlayerProfile } from "@/server/queries/player-profile";

type Props = { params: Promise<{ id: string }> };

async function loadProfile({ params }: Props) {
  const id = parseId((await params).id);
  return id === null ? null : getPlayerProfile(id);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: (await loadProfile(props))?.handle ?? "Player" };
}

export default async function PlayerProfilePage(props: Props) {
  const profile = await loadProfile(props);
  if (!profile) notFound();

  return (
    <Page>
      <PlayerHeader profile={profile} />
      <StatSummary stats={profile.stats} />
      <CardSection title="Glicko-2 rating over time">
        <RatingChart history={profile.glicko.history} />
      </CardSection>
      <div className="grid gap-6 lg:grid-cols-2">
        <AgentPool agents={profile.agentPool} />
        <RecentMatches matches={profile.recentMatches} showResultLetter />
      </div>
    </Page>
  );
}
