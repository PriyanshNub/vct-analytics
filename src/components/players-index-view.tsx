"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AzJumpNav } from "@/components/az-jump-nav";
import { StatCell } from "@/components/stat-cell";
import { Input } from "@/components/ui/input";
import { formatNumber, formatDecimal, formatDate, countryFlag } from "@/lib/format";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { PlayerIndexRow } from "@/lib/queries/players";

function letterOf(handle: string): string {
  const c = handle[0]?.toUpperCase() ?? "#";
  return /[A-Z]/.test(c) ? c : "#";
}

export function PlayersIndexView({ players, total }: { players: PlayerIndexRow[]; total: number }) {
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? players.filter((p) => p.handle.toLowerCase().includes(q)) : players;
  }, [players, search]);

  const sections = useMemo(() => {
    const m = new Map<string, PlayerIndexRow[]>();
    for (const p of filtered) {
      const letter = letterOf(p.handle);
      const list = m.get(letter) ?? [];
      list.push(p);
      m.set(letter, list);
    }
    return m;
  }, [filtered]);
  const availableLetters = new Set(sections.keys());

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <Input
          placeholder="Search players..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
        {search && (
          <span className="text-sm text-muted-foreground">
            {formatNumber(filtered.length)} of {formatNumber(total)} players
          </span>
        )}
      </div>

      {!search && <AzJumpNav availableLetters={availableLetters} />}

      {[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "#"].map((letter) => {
        const rows = sections.get(letter);
        if (!rows) return null;
        return (
          <section key={letter} id={search ? undefined : letter} className="scroll-mt-20">
            <div className="rounded-t-md bg-muted px-3 py-1.5 text-sm font-bold">{letter}</div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Player</TableHead>
                  <TableHead className="text-right">Maps</TableHead>
                  <TableHead className="text-right">Rounds</TableHead>
                  <TableHead className="text-right">K/D</TableHead>
                  <TableHead className="text-right">Rating</TableHead>
                  <TableHead className="text-right">Last played</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <Link href={`/players/${p.id}`} className="font-medium text-primary hover:underline">
                        {countryFlag(p.country)} {p.handle}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(p.maps)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(p.rounds)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatDecimal(p.kd)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      <StatCell stat={p.rating} format={(v) => formatDecimal(Number(v))} />
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">{formatDate(p.lastPlayed)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        );
      })}

      {search && filtered.length === 0 && (
        <p className="py-8 text-center text-sm text-muted-foreground">No players match &quot;{search}&quot;.</p>
      )}
    </div>
  );
}
