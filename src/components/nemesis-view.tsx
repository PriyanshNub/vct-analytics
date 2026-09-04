"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDecimal, formatNumber } from "@/lib/format";

type Show = "overperform" | "underperform";

type NemesisRecord = {
  player: { id: number; handle: string };
  opponent: { id: number; name: string | null };
  maps: number;
  baselineMaps: number;
  ratingVs: number;
  normalRating: number;
  deltaRating: number;
  acsVs: number;
  normalAcs: number;
  deltaAcs: number;
};

function summarySentence(show: Show, r: NemesisRecord): string {
  const verb = show === "overperform" ? "nemesis" : "kryptonite";
  const sign = r.deltaRating >= 0 ? "+" : "";
  return `${r.player.handle} is ${r.opponent.name}'s ${verb} — a ${formatDecimal(r.ratingVs, 2)} rating against them versus a normal ${formatDecimal(r.normalRating, 2)} (${sign}${formatDecimal(r.deltaRating, 2)}), across ${r.maps} maps.`;
}

export function NemesisView() {
  const [show, setShow] = useState<Show>("overperform");
  const [minMaps, setMinMaps] = useState(10);
  const [search, setSearch] = useState("");
  const [records, setRecords] = useState<NemesisRecord[]>([]);
  const [total, setTotal] = useState<number | null>(null);

  useEffect(() => {
    const params = new URLSearchParams({ show, minMaps: String(minMaps), limit: "50" });
    if (search.trim()) params.set("search", search.trim());
    fetch(`/api/nemesis?${params}`)
      .then((r) => r.json())
      .then((d) => {
        setRecords(d.records ?? []);
        setTotal(d.totalMatchups ?? null);
      });
  }, [show, minMaps, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4 rounded-md border p-4">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase text-muted-foreground">Show</span>
          <Button size="sm" variant={show === "overperform" ? "default" : "outline"} onClick={() => setShow("overperform")}>
            Overperform
          </Button>
          <Button size="sm" variant={show === "underperform" ? "default" : "outline"} onClick={() => setShow("underperform")}>
            Underperform
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase text-muted-foreground">Min maps</span>
          <Input
            type="number"
            min={1}
            value={minMaps}
            onChange={(e) => setMinMaps(Number(e.target.value) || 1)}
            className="w-20"
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase text-muted-foreground">Search</span>
          <Input
            placeholder="Type a player or team..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-xs"
          />
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between rounded-t-md bg-muted px-3 py-1.5">
          <span className="text-sm font-bold uppercase">
            {show === "overperform" ? "Biggest Overperformers" : "Biggest Underperformers"}
          </span>
          {total !== null && <span className="text-xs text-muted-foreground">{formatNumber(total)} matchups</span>}
        </div>
        {records[0] && <p className="border-x border-b p-3 text-sm text-muted-foreground">{summarySentence(show, records[0])}</p>}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>#</TableHead>
              <TableHead>Player</TableHead>
              <TableHead>Opponent</TableHead>
              <TableHead className="text-right">Maps</TableHead>
              <TableHead className="text-right">Rtg vs</TableHead>
              <TableHead className="text-right">Normal</TableHead>
              <TableHead className="text-right">Δ Rtg</TableHead>
              <TableHead className="text-right">ACS vs</TableHead>
              <TableHead className="text-right">Δ ACS</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {records.map((r, i) => (
              <TableRow key={r.player.id + "-" + r.opponent.id}>
                <TableCell>{i + 1}</TableCell>
                <TableCell className="font-medium">{r.player.handle}</TableCell>
                <TableCell>{r.opponent.name}</TableCell>
                <TableCell className="text-right tabular-nums">{r.maps}</TableCell>
                <TableCell className="text-right tabular-nums">{formatDecimal(r.ratingVs, 2)}</TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">
                  {formatDecimal(r.normalRating, 2)}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {r.deltaRating >= 0 ? "+" : ""}
                  {formatDecimal(r.deltaRating, 2)}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatDecimal(r.acsVs, 0)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {r.deltaAcs >= 0 ? "+" : ""}
                  {formatDecimal(r.deltaAcs, 0)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
