import Link from "next/link";
import { DownloadCardButton } from "@/components/shared/download-card-button";
import { StatCell } from "@/components/shared/stat-cell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { Gated } from "@/lib/gating";
import { countryFlag, formatDecimal, formatNumber } from "@/lib/format";
import type { PlayerProfile } from "@/server/queries/player-profile";

function Rating({ label, stat, digits }: { label: string; stat: Gated; digits: number }) {
  return (
    <div>
      <div className="text-xs uppercase text-muted-foreground">{label}</div>
      <div className="text-2xl font-bold tabular-nums">
        <StatCell stat={stat} format={(v) => formatDecimal(v, digits)} />
      </div>
    </div>
  );
}

export function PlayerHeader({ profile }: { profile: PlayerProfile }) {
  const { id, handle, country, role, currentTeam, stats, glicko } = profile;

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-4 pt-6">
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight">
              {countryFlag(country)} {handle}
            </h1>
            {role && <Badge variant="secondary">{role}</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {currentTeam ? (
              <>
                Currently{" "}
                <Link href={`/teams/${currentTeam.id}`} className="text-primary hover:underline">
                  {currentTeam.name}
                </Link>
              </>
            ) : (
              "No resolved team"
            )}
            {" · "}
            {formatNumber(stats.maps)} maps
          </p>
        </div>
        <div className="flex gap-6 text-right">
          <Rating label="Glicko" stat={glicko.current} digits={0} />
          <Rating label="MPR" stat={stats.mpr} digits={3} />
        </div>
        <DownloadCardButton href={`/api/card/player/${id}`} filename={`${handle}-card.png`} />
      </CardContent>
    </Card>
  );
}
