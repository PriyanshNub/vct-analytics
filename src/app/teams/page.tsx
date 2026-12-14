import type { Metadata } from "next";
import { getTeamsIndex } from "@/server/queries/teams";
import { TeamsIndexView } from "@/components/teams/teams-index-view";
import { formatNumber } from "@/lib/format";
import { Page } from "@/components/shared/page";

export const revalidate = 3600;

export const metadata: Metadata = { title: "Teams" };

export default async function TeamsPage() {
  const { teams, total } = await getTeamsIndex({ pageSize: 5000 });

  return (
    <Page
      title="Teams"
      description={<>Every team with a tier 1 VCT pro match since 2021 — {formatNumber(total)} teams.</>}
    >
      <TeamsIndexView teams={teams} total={total} />
    </Page>
  );
}
