"use client";

import { useEffect, useState } from "react";
import { FilterRow, Pill } from "@/components/filter-pill";
import { LeaderboardCard, type LeaderboardEntry } from "@/components/leaderboard-card";
import { formatNumber, formatDecimal, formatPercent } from "@/lib/format";

type Show = "players" | "teams";
type Era = "all" | "21-22" | "23plus";

type HomeData = {
  volume: Record<
    "kills" | "firstKills" | "assists" | "plusMinus" | "aces" | "clutchScore" | "mapsPlayed" | "roundsPlayed",
    LeaderboardEntry[]
  >;
  efficiency: Record<"rating" | "trueAdr" | "acs" | "kpr" | "kd" | "kast" | "fkRate" | "hsPct", LeaderboardEntry[]>;
};

const ERAS: { value: Era; label: string }[] = [
  { value: "all", label: "All" },
  { value: "21-22", label: "'21–22" },
  { value: "23plus", label: "'23+" },
];

const int = (v: number) => formatNumber(Math.round(v));
const dec = (digits: number) => (v: number) => formatDecimal(v, digits);
// FK rate is computed here as a 0-1 fraction -> formatPercent. KAST/HS%
// come straight from the source already on a 0-100 scale (see format.ts),
// so those two format as a plain decimal + "%" instead.
const fraction = (v: number) => formatPercent(v);
const sourcePct = (v: number) => `${formatDecimal(v, 1)}%`;

export function HomeView() {
  const [show, setShow] = useState<Show>("players");
  const [era, setEra] = useState<Era>("all");
  const [active, setActive] = useState(false);
  const [data, setData] = useState<HomeData | null>(null);

  useEffect(() => {
    const params = new URLSearchParams({ show, era });
    if (active) params.set("active", "true");
    fetch(`/api/home?${params}`)
      .then((r) => r.json())
      .then(setData);
  }, [show, era, active]);

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-2 rounded-md border p-4">
        <span className="text-xs font-semibold uppercase text-muted-foreground">Show</span>
        <Pill active={show === "players"} onClick={() => setShow("players")}>
          Players
        </Pill>
        <Pill active={show === "teams"} onClick={() => setShow("teams")}>
          Teams
        </Pill>
      </div>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-t-md bg-muted px-3 py-2">
          <h2 className="text-sm font-bold uppercase tracking-wide">All-Time Volume</h2>
          <FilterRow label="">
            {ERAS.map((e) => (
              <Pill key={e.value} active={era === e.value} onClick={() => setEra(e.value)}>
                {e.label}
              </Pill>
            ))}
          </FilterRow>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <LeaderboardCard
            title="Career Kills"
            caption="All-time kill leaders"
            entries={data?.volume.kills ?? []}
            show={show}
            format={int}
          />
          <LeaderboardCard
            title="Career First Kills"
            caption="All-time opening picks"
            entries={data?.volume.firstKills ?? []}
            show={show}
            format={int}
          />
          <LeaderboardCard
            title="Career Assists"
            caption="All-time assist leaders"
            entries={data?.volume.assists ?? []}
            show={show}
            format={int}
          />
          <LeaderboardCard
            title="Career +/-"
            caption="K – D differential"
            entries={data?.volume.plusMinus ?? []}
            show={show}
            format={(v) => (v >= 0 ? `+${int(v)}` : int(v))}
          />
          <LeaderboardCard
            title="Career Aces (5K Rounds)"
            caption="All-time ace rounds"
            entries={data?.volume.aces ?? []}
            show={show}
            format={int}
          />
          <LeaderboardCard
            title="Career Clutch Score"
            caption="1vN weighted (1v5 = 5 pts)"
            entries={data?.volume.clutchScore ?? []}
            show={show}
            format={int}
          />
          <LeaderboardCard
            title="Maps Played"
            caption="Career durability"
            entries={data?.volume.mapsPlayed ?? []}
            show={show}
            format={int}
          />
          <LeaderboardCard
            title="Total Rounds Played"
            caption="Career rounds"
            entries={data?.volume.roundsPlayed ?? []}
            show={show}
            format={int}
          />
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-t-md bg-muted px-3 py-2">
          <h2 className="text-sm font-bold uppercase tracking-wide">All-Time Efficiency</h2>
          <Pill active={active} onClick={() => setActive((a) => !a)}>
            Active (last 12 mo)
          </Pill>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <LeaderboardCard
            title="Rating"
            caption="Per-map rating"
            entries={data?.efficiency.rating ?? []}
            show={show}
            format={dec(2)}
          />
          <LeaderboardCard
            title="True ADR"
            caption="Total damage / total rounds"
            entries={data?.efficiency.trueAdr ?? []}
            show={show}
            format={dec(1)}
          />
          <LeaderboardCard
            title="Average Combat Score"
            caption="ACS per map"
            entries={data?.efficiency.acs ?? []}
            show={show}
            format={dec(1)}
          />
          <LeaderboardCard
            title="Kills Per Round"
            caption="Kills / total rounds"
            entries={data?.efficiency.kpr ?? []}
            show={show}
            format={dec(2)}
          />
          <LeaderboardCard
            title="K/D Ratio"
            caption="Kills ÷ deaths"
            entries={data?.efficiency.kd ?? []}
            show={show}
            format={dec(2)}
          />
          <LeaderboardCard
            title="KAST %"
            caption="Kill / Assist / Survive / Trade % per map"
            entries={data?.efficiency.kast ?? []}
            show={show}
            format={sourcePct}
          />
          <LeaderboardCard
            title="First-Kill Rate"
            caption="FK / (FK + FD)"
            entries={data?.efficiency.fkRate ?? []}
            show={show}
            format={fraction}
          />
          <LeaderboardCard
            title="Headshot %"
            caption="Per-map HS%"
            entries={data?.efficiency.hsPct ?? []}
            show={show}
            format={sourcePct}
          />
        </div>
      </section>
    </div>
  );
}
