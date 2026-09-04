import type { Metadata } from "next";
import Link from "next/link";
import { getPlayersIndex, type PlayerIndexRow } from "@/lib/queries/players";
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

export const revalidate = 3600; // static-ish list, refreshes hourly

export const metadata: Metadata = { title: "Players" };

function letterOf(handle: string): string {
  const c = handle[0]?.toUpperCase() ?? "#";
  return /[A-Z]/.test(c) ? c : "#";
}

export default async function PlayersPage() {
  // The A-Z page is one long list with anchor sections, not paginated —
  // matches the reference site. 1,226 players is small enough to fetch
  // in one query.
  const { players, total } = await getPlayersIndex({ pageSize: 5000 });

  const sections = new Map<string, PlayerIndexRow[]>();
  for (const p of players) {
    const letter = letterOf(p.handle);
    const list = sections.get(letter) ?? [];
    list.push(p);
    sections.set(letter, list);
  }
  const availableLetters = new Set(sections.keys());

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Players</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Every player with a tier 1 VCT pro match since 2021 — {formatNumber(total)} players.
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
                    <TableCell className="text-right text-muted-foreground">
                      {formatDate(p.lastPlayed)}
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
