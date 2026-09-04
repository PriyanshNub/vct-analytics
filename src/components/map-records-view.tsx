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
import { formatDate } from "@/lib/format";

type MapType = "longest_map" | "longest_series" | "dominance";

type MapRecord = {
  matchId: string;
  gameId?: string;
  mapName: string | null;
  duration?: string | null;
  rounds: number;
  overtimeRounds?: number;
  event: string | null;
  date: string | null;
  team0: string | null;
  team1: string | null;
  score?: { team0: number | null; team1: number | null };
  totalRounds?: number;
  mapCount?: number;
};

const TYPES: { value: MapType; label: string }[] = [
  { value: "longest_map", label: "Longest Maps" },
  { value: "longest_series", label: "Longest Series" },
  { value: "dominance", label: "Map Dominance" },
];

function summarySentence(type: MapType, r: MapRecord): string {
  if (type === "longest_series") {
    return `The longest series in VCT history is ${r.totalRounds} rounds across ${r.mapCount} maps — ${r.team0} vs ${r.team1} at ${r.event}.`;
  }
  if (type === "dominance") {
    const s0 = r.score?.team0 ?? 0;
    const s1 = r.score?.team1 ?? 0;
    const [winner, loser, wScore, lScore] = s0 > s1 ? [r.team0, r.team1, s0, s1] : [r.team1, r.team0, s1, s0];
    return `The most dominant map in VCT history is a ${wScore}-${lScore} win — ${winner} over ${loser} on ${r.mapName} at ${r.event}.`;
  }
  return `The longest map in VCT history is ${r.rounds} rounds — ${r.team0} vs ${r.team1} on ${r.mapName} at ${r.event}.`;
}

export function MapRecordsView() {
  const [type, setType] = useState<MapType>("longest_map");
  const [year, setYear] = useState<number | null>(null);
  const [region, setRegion] = useState<string | null>(null);
  const [sort, setSort] = useState<"most" | "fewest">("most");
  const [records, setRecords] = useState<MapRecord[]>([]);

  useEffect(() => {
    const params = new URLSearchParams({ type, sort, limit: "50" });
    if (year) params.set("year", String(year));
    if (region) params.set("region", region);
    fetch(`/api/records/maps?${params}`)
      .then((r) => r.json())
      .then((d) => setRecords(d.records ?? []));
  }, [type, year, region, sort]);

  return (
    <div className="space-y-6">
      <div className="flex gap-2">
        {TYPES.map((t) => (
          <Button key={t.value} variant={type === t.value ? "default" : "outline"} onClick={() => setType(t.value)}>
            {t.label}
          </Button>
        ))}
      </div>

      <RecordFilters
        year={year}
        onYearChange={setYear}
        region={region}
        onRegionChange={setRegion}
        sort={sort}
        onSortChange={setSort}
        sortLabels={["Longest / Most", "Shortest / Fewest"]}
      />

      <div>
        <div className="rounded-t-md bg-muted px-3 py-1.5 text-sm font-bold uppercase">
          {TYPES.find((t) => t.value === type)?.label}
        </div>
        {records[0] && <p className="border-x border-b p-3 text-sm text-muted-foreground">{summarySentence(type, records[0])}</p>}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>#</TableHead>
              {type === "longest_series" ? (
                <>
                  <TableHead className="text-right">Rounds</TableHead>
                  <TableHead className="text-right">Maps</TableHead>
                </>
              ) : (
                <>
                  <TableHead>Score</TableHead>
                  <TableHead className="text-right">Rds</TableHead>
                  <TableHead>Map</TableHead>
                  {type === "longest_map" && <TableHead className="text-right">OT</TableHead>}
                </>
              )}
              <TableHead>Matchup</TableHead>
              <TableHead>Event</TableHead>
              <TableHead className="text-right">Date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {records.map((r, i) => (
              <TableRow key={r.matchId + (r.gameId ?? "")}>
                <TableCell>{i + 1}</TableCell>
                {type === "longest_series" ? (
                  <>
                    <TableCell className="text-right tabular-nums">{r.totalRounds}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.mapCount}</TableCell>
                  </>
                ) : (
                  <>
                    <TableCell className="tabular-nums font-medium">
                      {r.score?.team0}–{r.score?.team1}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.rounds}</TableCell>
                    <TableCell>{r.mapName}</TableCell>
                    {type === "longest_map" && (
                      <TableCell className="text-right tabular-nums">
                        {r.overtimeRounds ? `+${r.overtimeRounds}` : ""}
                      </TableCell>
                    )}
                  </>
                )}
                <TableCell>
                  {r.team0} vs {r.team1}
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
