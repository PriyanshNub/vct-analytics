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
      })),
    });
  });
}
