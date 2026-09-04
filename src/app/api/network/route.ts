import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handleApiRoute } from "@/lib/api-response";
import { parseParams } from "@/lib/validation";

const querySchema = z.object({
  era: z.enum(["all", "2023+"]).default("all"),
  limit: z.coerce.number().int().min(1).max(200).default(25),
});

export async function GET(req: NextRequest) {
  return handleApiRoute(async () => {
    const { era, limit } = parseParams(querySchema, req.nextUrl.searchParams);

    const rows = await prisma.networkStats.findMany({
      where: { era },
      orderBy: { avgHops: "asc" },
      take: limit,
      include: { player: { select: { handle: true, country: true } } },
    });

    const componentSize = rows[0]?.componentSize ?? null;

    // "Teams" column: the distinct orgs *this player* has played for
    // (career history via PlayerTeamStint — same relation getTeamProfile's
    // roster query uses from the other direction), not their teammates'
    // orgs. Batch-fetched for just this page of rows, ordered chronologically
    // so a long-tenured player's badges read oldest-first.
    const playerIds = rows.map((r) => r.playerId);
    const stints = playerIds.length
      ? await prisma.playerTeamStint.findMany({
          where: { playerId: { in: playerIds } },
          orderBy: { startDate: "asc" },
          select: { playerId: true, team: { select: { id: true, name: true, country: true } } },
        })
      : [];
    const teamsByPlayer = new Map<number, { id: number; name: string; country: string | null }[]>();
    for (const s of stints) {
      const list = teamsByPlayer.get(s.playerId) ?? [];
      if (!list.some((t) => t.id === s.team.id)) list.push(s.team);
      teamsByPlayer.set(s.playerId, list);
    }

    return NextResponse.json({
      era,
      componentSize,
      players: rows.map((r) => ({
        id: r.playerId,
        handle: r.player.handle,
        country: r.player.country,
        avgHops: r.avgHops,
        maxHops: r.maxHops,
        weightedAvgHops: r.weightedAvgHops,
        seriesCount: r.seriesCount,
        teammateCount: r.teammateCount,
        teams: teamsByPlayer.get(r.playerId) ?? [],
      })),
    });
  });
}
