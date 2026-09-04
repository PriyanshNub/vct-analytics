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
import { formatDate, countryFlag } from "@/lib/format";

type Scope = "map" | "series";

type KillRecord = {
  player: { id: number; handle: string; country?: string | null };
  team: { id: number; name: string | null } | null;
  opponent?: string | null;
  matchId: string;
  mapName?: string | null;
  event: string | null;
  date: string | null;
  kills: number;
  deaths: number | null;
};

function summarySentence(scope: Scope, r: KillRecord): string {
  if (scope === "series") {
    return `The most kills by one player in a single VCT series is ${r.kills}, by ${r.player.handle} (${r.team?.name ?? "?"}) at ${r.event}.`;
  }
  return `The most kills by one player in a single VCT map is ${r.kills}, by ${r.player.handle} (${r.team?.name ?? "?"} vs ${r.opponent}) on ${r.mapName} at ${r.event}.`;
}

export function KillRecordsView() {
  const [scope, setScope] = useState<Scope>("map");
  const [year, setYear] = useState<number | null>(null);
  const [region, setRegion] = useState<string | null>(null);
  const [sort, setSort] = useState<"most" | "fewest">("most");
  const [records, setRecords] = useState<KillRecord[]>([]);

  useEffect(() => {
    const params = new URLSearchParams({ scope, sort, limit: "50" });
    if (year) params.set("year", String(year));
    if (region) params.set("region", region);
    fetch(`/api/records/kills?${params}`)
      .then((r) => r.json())
      .then((d) => setRecords(d.records ?? []));
  }, [scope, year, region, sort]);

  return (
    <div className="space-y-6">
      <div className="flex gap-2">
        <Button variant={scope === "map" ? "default" : "outline"} onClick={() => setScope("map")}>
          Most Kills · Map
        </Button>
        <Button variant={scope === "series" ? "default" : "outline"} onClick={() => setScope("series")}>
          Most Kills · Series
        </Button>
      </div>

      <RecordFilters
        year={year}
        onYearChange={setYear}
        region={region}
        onRegionChange={setRegion}
        sort={sort}
        onSortChange={setSort}
        sortLabels={["Most", "Fewest"]}
      />

      <div>
        <div className="rounded-t-md bg-muted px-3 py-1.5 text-sm font-bold uppercase">
          {scope === "map" ? "Most Kills in a Map" : "Most Kills in a Series"}
        </div>
        {records[0] && <p className="border-x border-b p-3 text-sm text-muted-foreground">{summarySentence(scope, records[0])}</p>}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>#</TableHead>
              <TableHead>Player</TableHead>
              <TableHead className="text-right">K</TableHead>
              <TableHead className="text-right">D</TableHead>
              {scope === "map" && <TableHead>Map</TableHead>}
              <TableHead>Matchup</TableHead>
              <TableHead>Event</TableHead>
              <TableHead className="text-right">Date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {records.map((r, i) => (
              <TableRow key={`${r.matchId}-${r.player.id}-${i}`}>
                <TableCell>{i + 1}</TableCell>
                <TableCell className="font-medium">
                  {countryFlag(r.player.country ?? null)} {r.player.handle}
                </TableCell>
                <TableCell className="text-right tabular-nums">{r.kills}</TableCell>
                <TableCell className="text-right tabular-nums">{r.deaths}</TableCell>
                {scope === "map" && <TableCell>{r.mapName}</TableCell>}
                <TableCell>
                  {r.team?.name} {scope === "map" ? `vs ${r.opponent}` : ""}
                </TableCell>
                <TableCell className="text-muted-foreground">{r.event}</TableCell>
                <TableCell className="text-right text-muted-foreground">{formatDate(r.date)}</TableCell>
              </TableRow>
            ))}
            {records.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                  No matches for these filters.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
