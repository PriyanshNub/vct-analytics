import type { Metadata } from "next";
import Link from "next/link";
import { getTeamsIndex, type TeamIndexRow } from "@/lib/queries/teams";
import { AzJumpNav } from "@/components/az-jump-nav";
import { StatCell } from "@/components/stat-cell";
import { formatNumber, formatDecimal, formatDate, countryFlag } from "@/lib/format";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const revalidate = 3600;

export const metadata: Metadata = { title: "Teams" };

function letterOf(name: string): string {
  const c = name[0]?.toUpperCase() ?? "#";
  return /[A-Z]/.test(c) ? c : "#";
}

export default async function TeamsPage() {
  const { teams, total } = await getTeamsIndex({ pageSize: 5000 });

  const sections = new Map<string, TeamIndexRow[]>();
  for (const t of teams) {
    const letter = letterOf(t.name);
    const list = sections.get(letter) ?? [];
    list.push(t);
    sections.set(letter, list);
  }
  const availableLetters = new Set(sections.keys());

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Teams</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Every team with a tier 1 VCT pro match since 2021 — {formatNumber(total)} teams.
        </p>
      </div>

      <AzJumpNav availableLetters={availableLetters} />

      {[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "#"].map((letter) => {
        const rows = sections.get(letter);
        if (!rows) return null;
        return (
          <section key={letter} id={letter} className="scroll-mt-20">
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
                    <TableCell className="text-right text-muted-foreground">
                      {formatDate(t.lastPlayed)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        );
      })}
    </div>
  );
}
