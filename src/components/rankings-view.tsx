"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { StatCell } from "@/components/stat-cell";
import { REGIONS } from "@/components/record-filters";
import { formatDecimal, formatNumber, countryFlag } from "@/lib/format";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type Gated = { value: number | null; available: boolean };
type TeamRow = {
  id: number;
  handle: string;
  country: string | null;
  maps: number;
  kd: number;
  rating?: Gated;
};

type RegionData = { teams: TeamRow[]; loading: boolean };

export function RankingsView() {
  const [byRegion, setByRegion] = useState<Record<string, RegionData>>(
    Object.fromEntries(REGIONS.map((r) => [r, { teams: [], loading: true }])),
  );

  useEffect(() => {
    REGIONS.forEach((region) => {
      const params = new URLSearchParams({
        show: "teams",
        region,
        sortBy: "rating",
        sortDir: "desc",
        minMaps: "10",
        pageSize: "10",
      });
      fetch(`/api/stats?${params}`)
        .then((r) => r.json())
        .then((d) => {
          setByRegion((prev) => ({ ...prev, [region]: { teams: d.players ?? [], loading: false } }));
        });
    });
  }, []);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {REGIONS.map((region) => {
        const data = byRegion[region];
        return (
          <div key={region}>
            <div className="rounded-t-md bg-muted px-3 py-1.5 text-sm font-bold uppercase">{region}</div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  <TableHead>Team</TableHead>
                  <TableHead className="text-right">Maps</TableHead>
                  <TableHead className="text-right">K/D</TableHead>
                  <TableHead className="text-right">Rating</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.teams.map((t, i) => (
                  <TableRow key={t.id}>
                    <TableCell>{i + 1}</TableCell>
                    <TableCell className="font-medium">
                      <Link href={`/teams/${t.id}`} className="text-primary hover:underline">
                        {countryFlag(t.country)} {t.handle}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(t.maps)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatDecimal(t.kd)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      <StatCell stat={t.rating} format={(v) => formatDecimal(Number(v))} />
                    </TableCell>
                  </TableRow>
                ))}
                {!data.loading && data.teams.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
                      No qualifying teams in this region yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        );
      })}
    </div>
  );
}
