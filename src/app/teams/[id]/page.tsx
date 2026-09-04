import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getTeamProfile } from "@/lib/queries/team-profile";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate, formatPercent, formatNumber, countryFlag } from "@/lib/format";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id)) return {};
  const team = await getTeamProfile(id);
  return { title: team ? team.name : "Team" };
}

export default async function TeamProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id)) notFound();

  const team = await getTeamProfile(id);
  if (!team) notFound();

  const totalMaps = team.mapWinRates.reduce((acc, r) => acc + r.played, 0);
  const totalWins = team.mapWinRates.reduce((acc, r) => acc + r.wins, 0);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">
              {countryFlag(team.country)} {team.name}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatNumber(totalMaps)} maps · {totalMaps > 0 ? formatPercent(totalWins / totalMaps) : "—"} map
              win rate
            </p>
          </div>
          <Button
            variant="outline"
            nativeButton={false}
            render={<a href={`/api/card/team/${team.id}`} download={`${team.name}-card.png`} />}
          >
            Download card
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Roster</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-3 text-xs text-muted-foreground">
              Most recent resolved team per player — a player with no later stint elsewhere still shows
              here even if inactive (no explicit active/inactive flag in the source data).
            </p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Player</TableHead>
                  <TableHead className="text-right">Since</TableHead>
                  <TableHead className="text-right">Maps</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {team.roster.map((r) => (
                  <TableRow key={r.playerId}>
                    <TableCell>
                      <Link href={`/players/${r.playerId}`} className="font-medium text-primary hover:underline">
                        {countryFlag(r.country)} {r.handle}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">{formatDate(r.since)}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.mapsPlayed}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent matches</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Result</TableHead>
                  <TableHead>Opponent</TableHead>
                  <TableHead>Event</TableHead>
                  <TableHead className="text-right">Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {team.recentMatches.map((m) => (
                  <TableRow key={m.matchId}>
                    <TableCell>
                      <Badge variant={m.result === "W" ? "default" : "destructive"}>
                        {m.score.us}-{m.score.them}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {m.opponent ? (
                        <Link href={`/teams/${m.opponent.id}`} className="text-primary hover:underline">
                          {m.opponent.name}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{m.event}</TableCell>
                    <TableCell className="text-right text-muted-foreground">{formatDate(m.date)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Map win rates</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Map</TableHead>
                <TableHead className="text-right">Played</TableHead>
                <TableHead className="text-right">Wins</TableHead>
                <TableHead className="text-right">Win rate</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {team.mapWinRates.map((r) => (
                <TableRow key={r.mapName}>
                  <TableCell className="font-medium">{r.mapName}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.played}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.wins}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.winRate !== null ? formatPercent(r.winRate) : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
