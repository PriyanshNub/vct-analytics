import { StatCardImage } from "@/components/cards/stat-card-image";
import type { Gated } from "@/lib/gating";
import { countryFlag, formatDecimal, formatNumber } from "@/lib/format";
import { cardRoute } from "@/server/card-route";
import { getPlayerCard } from "@/server/queries/cards/player-card";

/** "—" when unavailable; `scale` turns a 0-1 fraction into a percentage. */
function show(stat: Gated, suffix = "", scale = 1) {
  return stat.value === null ? "—" : `${formatDecimal(stat.value * scale, 1)}${suffix}`;
}

export const GET = cardRoute("Player", getPlayerCard, ({ country, handle, role, maps, kd, stats, radar }) => (
  <StatCardImage
    title={`${countryFlag(country)} ${handle}`}
    badge={role}
    subtitle={`${formatNumber(maps)} maps · K/D ${formatDecimal(kd)}`}
    stats={[
      { label: "ACS", value: show(stats.acs) },
      { label: "ADR", value: show(stats.adr) },
      { label: "KAST", value: show(stats.kast, "%") },
      { label: "HS%", value: show(stats.hsPct, "%") },
      { label: "Clutch%", value: show(stats.clutchPct, "%", 100) },
    ]}
    radar={radar}
    accent="#2a78d6"
    footer="Entry / Trading / Clutch / Utility / Consistency — career percentile vs. all tier-1 players"
  />
));
