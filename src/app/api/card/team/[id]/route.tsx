import { StatCardImage } from "@/components/cards/stat-card-image";
import type { Gated } from "@/lib/gating";
import { countryFlag, formatNumber, formatPercent } from "@/lib/format";
import { cardRoute } from "@/server/card-route";
import { getTeamCard } from "@/server/queries/cards/team-card";

const show = (stat: Gated) => (stat.value === null ? "—" : formatPercent(stat.value));

export const GET = cardRoute("Team", getTeamCard, ({ country, name, maps, stats, radar }) => (
  <StatCardImage
    title={`${countryFlag(country)} ${name}`}
    subtitle={`${formatNumber(maps)} maps · Round diff ${stats.roundDiff >= 0 ? "+" : ""}${stats.roundDiff}`}
    stats={[
      { label: "Map win%", value: show(stats.mapWinRate) },
      { label: "Attack win%", value: show(stats.attackWinRate) },
      { label: "Defense win%", value: show(stats.defenseWinRate) },
      { label: "Pistol win%", value: show(stats.pistolWinRate) },
    ]}
    radar={radar}
    accent="#eb6834"
    footer="Attack / Defense / Pistols / Firepower / Consistency — percentile vs. all tier-1 teams"
  />
));
