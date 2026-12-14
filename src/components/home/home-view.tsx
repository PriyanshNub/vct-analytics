"use client";

import { useState } from "react";
import { LeaderboardCard } from "@/components/home/leaderboard-card";
import { InlineControl, Pill, ToggleGroup } from "@/components/shared/controls";
import { buildUrl, useApi } from "@/hooks/use-api";
import { formatDecimal, formatNumber, formatPercent, formatSourcePercent } from "@/lib/format";
import type { CareerLeaderboards } from "@/server/queries/career-leaderboards";

type Show = "players" | "teams";
type Era = "all" | "21-22" | "23plus";

const SHOWS = [
  { value: "players", label: "Players" },
  { value: "teams", label: "Teams" },
] as const;

const ERAS = [
  { value: "all", label: "All" },
  { value: "21-22", label: "'21–22" },
  { value: "23plus", label: "'23+" },
] as const;

const int = (v: number) => formatNumber(Math.round(v));
const dec = (digits: number) => (v: number) => formatDecimal(v, digits);

type CardConfig<K> = { key: K; title: string; caption: string; format: (v: number) => string };

const VOLUME_CARDS: CardConfig<keyof CareerLeaderboards["volume"]>[] = [
  { key: "kills", title: "Career Kills", caption: "All-time kill leaders", format: int },
  { key: "firstKills", title: "Career First Kills", caption: "All-time opening picks", format: int },
  { key: "assists", title: "Career Assists", caption: "All-time assist leaders", format: int },
  { key: "plusMinus", title: "Career +/-", caption: "K – D differential", format: (v) => (v >= 0 ? `+${int(v)}` : int(v)) },
  { key: "aces", title: "Career Aces (5K Rounds)", caption: "All-time ace rounds", format: int },
  { key: "clutchScore", title: "Career Clutch Score", caption: "1vN weighted (1v5 = 5 pts)", format: int },
  { key: "mapsPlayed", title: "Maps Played", caption: "Career durability", format: int },
  { key: "roundsPlayed", title: "Total Rounds Played", caption: "Career rounds", format: int },
];

const EFFICIENCY_CARDS: CardConfig<keyof CareerLeaderboards["efficiency"]>[] = [
  { key: "rating", title: "Rating", caption: "Per-map rating", format: dec(2) },
  { key: "trueAdr", title: "True ADR", caption: "Total damage / total rounds", format: dec(1) },
  { key: "acs", title: "Average Combat Score", caption: "ACS per map", format: dec(1) },
  { key: "kpr", title: "Kills Per Round", caption: "Kills / total rounds", format: dec(2) },
  { key: "kd", title: "K/D Ratio", caption: "Kills ÷ deaths", format: dec(2) },
  { key: "kast", title: "KAST %", caption: "Kill / Assist / Survive / Trade % per map", format: formatSourcePercent },
  { key: "fkRate", title: "First-Kill Rate", caption: "FK / (FK + FD)", format: (v) => formatPercent(v) },
  { key: "hsPct", title: "Headshot %", caption: "Per-map HS%", format: formatSourcePercent },
];

function SectionBar({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-t-md bg-muted px-3 py-2">
      <h2 className="text-sm font-bold uppercase tracking-wide">{title}</h2>
      {children}
    </div>
  );
}

export function HomeView() {
  const [show, setShow] = useState<Show>("players");
  const [era, setEra] = useState<Era>("all");
  const [active, setActive] = useState(false);
  const { data } = useApi<CareerLeaderboards>(buildUrl("/api/home", { show, era, active }));

  return (
    <div className="space-y-8">
      <div className="rounded-md border p-4">
        <InlineControl label="Show">
          <ToggleGroup options={SHOWS} value={show} onChange={setShow} />
        </InlineControl>
      </div>

      <section className="space-y-4">
        <SectionBar title="All-Time Volume">
          <ToggleGroup options={ERAS} value={era} onChange={setEra} />
        </SectionBar>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {VOLUME_CARDS.map(({ key, ...card }) => (
            <LeaderboardCard key={key} {...card} entries={data?.volume[key] ?? []} show={show} />
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <SectionBar title="All-Time Efficiency">
          <Pill active={active} onClick={() => setActive((a) => !a)}>
            Active (last 12 mo)
          </Pill>
        </SectionBar>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {EFFICIENCY_CARDS.map(({ key, ...card }) => (
            <LeaderboardCard key={key} {...card} entries={data?.efficiency[key] ?? []} show={show} />
          ))}
        </div>
      </section>
    </div>
  );
}
