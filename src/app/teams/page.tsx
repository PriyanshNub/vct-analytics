import type { Metadata } from "next";
import { getTeamsIndex } from "@/lib/queries/teams";
import { TeamsIndexView } from "@/components/teams-index-view";
import { formatNumber } from "@/lib/format";

export const revalidate = 3600;

export const metadata: Metadata = { title: "Teams" };

export default async function TeamsPage() {
  const { teams, total } = await getTeamsIndex({ pageSize: 5000 });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Teams</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Every team with a tier 1 VCT pro match since 2021 — {formatNumber(total)} teams.
        </p>
      </div>

      <TeamsIndexView teams={teams} total={total} />
    </div>
  );
}
