"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDecimal, formatNumber, countryFlag } from "@/lib/format";

type Era = "all" | "2023+";

type LeaderboardRow = {
  id: number;
  handle: string;
  country: string | null;
  avgHops: number;
  maxHops: number;
  weightedAvgHops: number;
  seriesCount: number;
  teammateCount: number;
  teams: { id: number; name: string }[];
};

type PathResult = {
  connected: boolean;
  hops?: number;
  path: { id: number; handle: string; country: string | null }[];
};

export function NetworkView() {
  const [era, setEra] = useState<Era>("all");
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [componentSize, setComponentSize] = useState<number | null>(null);
  const [players, setPlayers] = useState<{ id: number; handle: string }[]>([]);
  const [fromQuery, setFromQuery] = useState("");
  const [toQuery, setToQuery] = useState("");
  const [pathResult, setPathResult] = useState<PathResult | null>(null);
  const [pathLoading, setPathLoading] = useState(false);

  useEffect(() => {
    fetch(`/api/network?era=${era}&limit=25`)
      .then((r) => r.json())
      .then((d) => {
        setRows(d.players ?? []);
        setComponentSize(d.componentSize ?? null);
      });
  }, [era]);

  useEffect(() => {
    fetch(`/api/players/lookup`)
      .then((r) => r.json())
      .then((d) => setPlayers(d.players ?? []));
  }, []);

  const findPlayer = (query: string) =>
    players.find((p) => p.handle.toLowerCase() === query.trim().toLowerCase());

  async function connectPlayers() {
    const from = findPlayer(fromQuery);
    const to = findPlayer(toQuery);
    if (!from || !to) return;
    setPathLoading(true);
    setPathResult(null);
    try {
      const res = await fetch(`/api/network/path?from=${from.id}&to=${to.id}&era=${era}`);
      const data = await res.json();
      setPathResult(data);
    } finally {
      setPathLoading(false);
    }
  }

  const fromValid = !!findPlayer(fromQuery);
  const toValid = !!findPlayer(toQuery);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 rounded-md border p-4">
        <span className="text-xs font-semibold uppercase text-muted-foreground">Era</span>
        <Button size="sm" variant={era === "all" ? "default" : "outline"} onClick={() => setEra("all")}>
          All time
        </Button>
        <Button size="sm" variant={era === "2023+" ? "default" : "outline"} onClick={() => setEra("2023+")}>
          &apos;23+
        </Button>
        {componentSize !== null && (
          <span className="ml-2 text-sm text-muted-foreground">{formatNumber(componentSize)} players, all seasons</span>
        )}
      </div>

      <div className="space-y-3 rounded-md border p-4">
        <h2 className="text-sm font-semibold uppercase text-muted-foreground">Connect two players</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            list="network-players"
            placeholder="From..."
            value={fromQuery}
            onChange={(e) => setFromQuery(e.target.value)}
            className="max-w-xs"
          />
          <span>→</span>
          <Input
            list="network-players"
            placeholder="To..."
            value={toQuery}
            onChange={(e) => setToQuery(e.target.value)}
            className="max-w-xs"
          />
          <datalist id="network-players">
            {players.map((p) => (
              <option key={p.id} value={p.handle} />
            ))}
          </datalist>
          <Button onClick={connectPlayers} disabled={!fromValid || !toValid || pathLoading}>
            {pathLoading ? "Finding..." : "Connect"}
          </Button>
        </div>
        {pathResult && (
          <div className="text-sm">
            {pathResult.connected ? (
              <p>
                <span className="font-medium">{pathResult.hops} hops:</span>{" "}
                {pathResult.path.map((p, i) => (
                  <span key={p.id}>
                    {i > 0 && " → "}
                    {countryFlag(p.country)} {p.handle}
                  </span>
                ))}
              </p>
            ) : (
              <p className="text-muted-foreground">No connection found in this era.</p>
            )}
          </div>
        )}
      </div>

      <div>
        <div className="rounded-t-md bg-muted px-3 py-1.5 text-sm font-bold uppercase">Closest to everyone</div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>#</TableHead>
              <TableHead>Player</TableHead>
              <TableHead className="text-right">Hops</TableHead>
              <TableHead className="text-right">Max</TableHead>
              <TableHead className="text-right">Wtd</TableHead>
              <TableHead className="text-right">Series</TableHead>
              <TableHead className="text-right">Tm</TableHead>
              <TableHead>Teams</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, i) => (
              <TableRow key={r.id}>
                <TableCell>{i + 1}</TableCell>
                <TableCell className="font-medium">
                  {countryFlag(r.country)} {r.handle}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatDecimal(r.avgHops)}</TableCell>
                <TableCell className="text-right tabular-nums">{r.maxHops}</TableCell>
                <TableCell className="text-right tabular-nums">{formatDecimal(r.weightedAvgHops)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatNumber(r.seriesCount)}</TableCell>
                <TableCell className="text-right tabular-nums">{r.teammateCount}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-1">
                    {r.teams.slice(0, 3).map((t) => (
                      <Link key={t.id} href={`/teams/${t.id}`}>
                        <Badge variant="secondary" className="font-normal hover:bg-accent">
                          {t.name}
                        </Badge>
                      </Link>
                    ))}
                    {r.teams.length > 3 && (
                      <Badge variant="outline" className="font-normal">
                        +{r.teams.length - 3}
                      </Badge>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
