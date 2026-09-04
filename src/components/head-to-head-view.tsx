"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { RecordFilters } from "@/components/record-filters";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate, formatDecimal, formatNumber } from "@/lib/format";

type Tab = "differentials" | "most_stomps" | "most_stomped";
type Mode = "series" | "map";
type RankBy = "diff" | "per_round";

type DiffRecord = {
  matchId: string;
  gameId: string | null;
  killer: { id: number; handle: string };
  victim: { id: number; handle: string };
  kFor: number;
  kAgainst: number;
  diff: number;
  diffPerRound: number;
  matchup: string;
  event: string | null;
  date: string | null;
};
type LeaderboardRecord = { id: number; handle: string; count: number };

const TABS: { value: Tab; label: string }[] = [
  { value: "differentials", label: "Biggest Differentials" },
  { value: "most_stomps", label: "Most Stomps" },
  { value: "most_stomped", label: "Most Stomped" },
];

function summarySentence(r: DiffRecord): string {
  return `The biggest head-to-head kill gap in a VCT series is ${r.diff} — ${r.killer.handle} out-killed ${r.victim.handle} ${r.kFor}–${r.kAgainst} (${r.matchup}) at ${r.event}.`;
}

export function HeadToHeadView() {
  const [tab, setTab] = useState<Tab>("differentials");
  const [mode, setMode] = useState<Mode>("series");
  const [rankBy, setRankBy] = useState<RankBy>("diff");
  const [year, setYear] = useState<number | null>(null);
  const [region, setRegion] = useState<string | null>(null);
  const [diffRecords, setDiffRecords] = useState<DiffRecord[]>([]);
  const [leaderRecords, setLeaderRecords] = useState<LeaderboardRecord[]>([]);
  const [totalStomps, setTotalStomps] = useState<number | null>(null);

  useEffect(() => {
    const params = new URLSearchParams({ tab, mode, rankBy, limit: "50" });
    if (year) params.set("year", String(year));
    if (region) params.set("region", region);
    fetch(`/api/head-to-head?${params}`)
      .then((r) => r.json())
      .then((d) => {
        setTotalStomps(d.totalStomps ?? null);
        if (tab === "differentials") setDiffRecords(d.records ?? []);
        else setLeaderRecords(d.records ?? []);
      });
  }, [tab, mode, rankBy, year, region]);

  return (
    <div className="space-y-6">
      <div className="flex gap-2">
        {TABS.map((t) => (
          <Button key={t.value} variant={tab === t.value ? "default" : "outline"} onClick={() => setTab(t.value)}>
            {t.label}
          </Button>
        ))}
      </div>

      <div className="space-y-3 rounded-md border p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-16 shrink-0 text-xs font-semibold uppercase text-muted-foreground">Mode</span>
          <Button size="sm" variant={mode === "series" ? "default" : "outline"} onClick={() => setMode("series")}>
            Series
          </Button>
          <Button size="sm" variant={mode === "map" ? "default" : "outline"} onClick={() => setMode("map")}>
            Map
          </Button>
        </div>
        {tab === "differentials" && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-16 shrink-0 text-xs font-semibold uppercase text-muted-foreground">Rank by</span>
            <Button size="sm" variant={rankBy === "diff" ? "default" : "outline"} onClick={() => setRankBy("diff")}>
              Kill diff
            </Button>
            <Button
              size="sm"
              variant={rankBy === "per_round" ? "default" : "outline"}
              onClick={() => setRankBy("per_round")}
            >
              Per round
            </Button>
          </div>
        )}
      </div>

      <RecordFilters year={year} onYearChange={setYear} region={region} onRegionChange={setRegion} />

      <div>
        <div className="flex items-center justify-between rounded-t-md bg-muted px-3 py-1.5">
          <span className="text-sm font-bold uppercase">{TABS.find((t) => t.value === tab)?.label}</span>
          {totalStomps !== null && (
            <span className="text-xs text-muted-foreground">{formatNumber(totalStomps)} stomps</span>
          )}
        </div>
        {tab === "differentials" && diffRecords[0] && (
          <p className="border-x border-b p-3 text-sm text-muted-foreground">{summarySentence(diffRecords[0])}</p>
        )}

        {tab === "differentials" ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>#</TableHead>
                <TableHead>Killer</TableHead>
                <TableHead>Victim</TableHead>
                <TableHead className="text-right">K For</TableHead>
                <TableHead className="text-right">K Agst</TableHead>
                <TableHead className="text-right">Diff</TableHead>
                <TableHead className="text-right">Diff/Rd</TableHead>
                <TableHead>Matchup</TableHead>
                <TableHead>Event</TableHead>
                <TableHead className="text-right">Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {diffRecords.map((r, i) => (
                <TableRow key={`${r.matchId}-${r.gameId ?? ""}-${r.killer.id}-${r.victim.id}`}>
                  <TableCell>{i + 1}</TableCell>
                  <TableCell className="font-medium">{r.killer.handle}</TableCell>
                  <TableCell>{r.victim.handle}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.kFor}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.kAgainst}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{r.diff}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatDecimal(r.diffPerRound, 2)}</TableCell>
                  <TableCell className="text-muted-foreground">{r.matchup}</TableCell>
                  <TableCell className="text-muted-foreground">{r.event}</TableCell>
                  <TableCell className="text-right text-muted-foreground">{formatDate(r.date)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>#</TableHead>
                <TableHead>Player</TableHead>
                <TableHead className="text-right">{tab === "most_stomps" ? "Stomps" : "Times Stomped"}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {leaderRecords.map((r, i) => (
                <TableRow key={r.id}>
                  <TableCell>{i + 1}</TableCell>
                  <TableCell className="font-medium">{r.handle}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.count}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
