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
import type { TeamIndexRow } from "@/lib/queries/teams";

function letterOf(name: string): string {
  const c = name[0]?.toUpperCase() ?? "#";
  return /[A-Z]/.test(c) ? c : "#";
}

export function TeamsIndexView({ teams, total }: { teams: TeamIndexRow[]; total: number }) {
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? teams.filter((t) => t.name.toLowerCase().includes(q)) : teams;
  }, [teams, search]);

  const sections = useMemo(() => {
    const m = new Map<string, TeamIndexRow[]>();
    for (const t of filtered) {
      const letter = letterOf(t.name);
      const list = m.get(letter) ?? [];
      list.push(t);
      m.set(letter, list);
    }
    return m;
  }, [filtered]);
  const availableLetters = new Set(sections.keys());

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <Input
          placeholder="Search teams..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
        {search && (
          <span className="text-sm text-muted-foreground">
            {formatNumber(filtered.length)} of {formatNumber(total)} teams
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
                  <TableHead>Team</TableHead>
                  <TableHead className="text-right">Record</TableHead>
                  <TableHead className="text-right">Maps</TableHead>
                  <TableHead className="text-right">K/D</TableHead>
                  <TableHead className="text-right">Rating</TableHead>
                  <TableHead className="text-right">Last played</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell>
                      <Link href={`/teams/${t.id}`} className="font-medium text-primary hover:underline">
                        {countryFlag(t.country)} {t.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {t.wins}–{t.losses}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(t.maps)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatDecimal(t.kd)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      <StatCell stat={t.rating} format={(v) => formatDecimal(Number(v))} />
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">{formatDate(t.lastPlayed)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        );
      })}

      {search && filtered.length === 0 && (
        <p className="py-8 text-center text-sm text-muted-foreground">No teams match &quot;{search}&quot;.</p>
      )}
    </div>
  );
}
