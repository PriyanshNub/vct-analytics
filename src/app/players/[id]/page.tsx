import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getPlayerProfile } from "@/lib/queries/player-profile";
import { StatCell } from "@/components/stat-cell";
import { RatingChart } from "@/components/rating-chart";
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
import { formatDate, formatDecimal, formatNumber, formatPercent, countryFlag } from "@/lib/format";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id)) return {};
  const profile = await getPlayerProfile(id);
  return { title: profile ? profile.handle : "Player" };
}

export default async function PlayerProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id)) notFound();

  const profile = await getPlayerProfile(id);
  if (!profile) notFound();

  const s = profile.stats;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-4 pt-6">
          <div className="flex-1">
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-bold tracking-tight">
                {countryFlag(profile.country)} {profile.handle}
              </h1>
              {profile.role && <Badge variant="secondary">{profile.role}</Badge>}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {profile.currentTeam ? (
                <>
                  Currently{" "}
                  <Link href={`/teams/${profile.currentTeam.id}`} className="text-primary hover:underline">
                    {profile.currentTeam.name}
                  </Link>
                </>
              ) : (
                "No resolved team"
              )}
              {" · "}
              {formatNumber(s.maps)} maps
            </p>
          </div>
          <div className="flex gap-6 text-right">
            <div>
              <div className="text-xs uppercase text-muted-foreground">Glicko</div>
              <div className="text-2xl font-bold tabular-nums">
                <StatCell stat={profile.glicko.current} format={(v) => formatDecimal(Number(v), 0)} />
              </div>
            </div>
            <div>
              <div className="text-xs uppercase text-muted-foreground">MPR</div>
              <div className="text-2xl font-bold tabular-nums">
                <StatCell stat={s.mpr} format={(v) => formatDecimal(Number(v), 3)} />
              </div>
            </div>
          </div>
          <Button
            variant="outline"
            nativeButton={false}
            render={<a href={`/api/card/player/${profile.id}`} download={`${profile.handle}-card.png`} />}
          >
            Download card
          </Button>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        <StatCard label="Rating" stat={s.rating} format={(v) => formatDecimal(Number(v), 2)} />
        <StatCard label="ACS" stat={s.acs} format={(v) => formatDecimal(Number(v), 1)} />
        <StatCard label="ADR" stat={s.adr} format={(v) => formatDecimal(Number(v), 1)} />
        <StatCard label="KAST" stat={s.kast} format={(v) => `${formatDecimal(Number(v), 1)}%`} />
        <StatCard label="HS%" stat={s.hsPct} format={(v) => `${formatDecimal(Number(v), 1)}%`} />
        <StatCard label="K/D" stat={{ value: s.kd, available: true }} format={(v) => formatDecimal(Number(v))} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Glicko-2 rating over time</CardTitle>
        </CardHeader>
        <CardContent>
          <RatingChart history={profile.glicko.history} />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Agent pool</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Agent</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead className="text-right">Maps</TableHead>
                  <TableHead className="text-right">Pick%</TableHead>
                  <TableHead className="text-right">Win%</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {profile.agentPool.map((a) => (
                  <TableRow key={a.agent}>
                    <TableCell className="font-medium capitalize">{a.agent}</TableCell>
                    <TableCell className="text-muted-foreground">{a.role ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.maps}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatPercent(a.pickRate)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {a.winRate !== null ? formatPercent(a.winRate) : "—"}
                    </TableCell>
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
                {profile.recentMatches.map((m) => (
                  <TableRow key={m.matchId}>
                    <TableCell>
                      <Badge variant={m.result === "W" ? "default" : "destructive"}>
                        {m.result ?? "—"} {m.score.us}-{m.score.them}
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
    </div>
  );
}

function StatCard({
  label,
  stat,
  format,
}: {
  label: string;
  stat: { value: number | string | null; available: boolean; mapsCounted?: number; mapsTotal?: number };
  format: (v: number | string) => string;
}) {
  return (
    <Card>
      <CardContent className="pt-4">
        <div className="text-xs uppercase text-muted-foreground">{label}</div>
        <div className="text-xl font-bold tabular-nums">
          <StatCell stat={stat} format={format} />
        </div>
      </CardContent>
    </Card>
  );
}
