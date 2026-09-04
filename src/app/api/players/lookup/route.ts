import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleApiRoute } from "@/lib/api-response";

/**
 * Lightweight { id, handle } list for every player — intended for
 * client-side autocomplete (e.g. the /network "connect two players"
 * search), not the general player index. Deliberately separate from
 * GET /api/players, which caps pageSize at 200 as a sane public API
 * limit; this endpoint exists specifically because that cap is the right
 * call there and wrong here.
 */
export async function GET() {
  return handleApiRoute(async () => {
    const players = await prisma.player.findMany({
      select: { id: true, handle: true },
      orderBy: { handle: "asc" },
    });
    return NextResponse.json({ players });
  });
}
