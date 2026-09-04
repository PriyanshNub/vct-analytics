import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handleApiRoute } from "@/lib/api-response";
import { parseParams } from "@/lib/validation";

const querySchema = z.object({
  show: z.enum(["overperform", "underperform"]).default("overperform"),
  minMaps: z.coerce.number().int().min(1).default(10),
  search: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

type NemesisRow = {
  playerId: number;
  handle: string;
  playerCountry: string | null;
  opponentId: number;
  opponentName: string | null;
  opponentCountry: string | null;
  mapsVs: number;
  rtgVs: number;
  acsVs: number;
  normalRtg: number;
  normalAcs: number;
  baselineMaps: number;
};

export async function GET(req: NextRequest) {
  return handleApiRoute(async () => {
    const q = parseParams(querySchema, req.nextUrl.searchParams);

    // Single pass: each player's career totals (gated by
    // performanceAvailable) computed once in `totals`, then the
    // vs-opponent slice subtracted out to get their baseline "elsewhere"
    // average — avoids an O(pairs) self-join re-averaging every other row
    // per pair. Both the vs-opponent sample and the baseline sample must
    // clear minMaps (per the reference site's own stated rule: "needs 10+
    // maps against the team and a 10+ map baseline elsewhere").
    const rows = await prisma.$queryRaw<NemesisRow[]>`
      WITH player_opp AS (
        SELECT
          pm."playerId",
          (CASE WHEN pm."teamIdx" = 0 THEN m."team1Id" ELSE m."team0Id" END) AS "opponentTeamId",
          pm."ratingAll" AS rating,
          pm."acsAll"::float8 AS acs
        FROM player_map pm
        JOIN maps mp ON pm."matchId" = mp."matchId" AND pm."gameId" = mp."gameId"
        JOIN matches m ON pm."matchId" = m.id
        WHERE mp."performanceAvailable" AND pm."ratingAll" IS NOT NULL AND pm."teamId" IS NOT NULL
      ),
      vs_opp AS (
        SELECT "playerId", "opponentTeamId",
          AVG(rating) AS "rtgVs", AVG(acs) AS "acsVs", COUNT(*) AS "mapsVs"
        FROM player_opp
        WHERE "opponentTeamId" IS NOT NULL
        GROUP BY "playerId", "opponentTeamId"
      ),
      totals AS (
        SELECT "playerId", SUM(rating) AS "rtgSum", SUM(acs) AS "acsSum", COUNT(*) AS "mapsTotal"
        FROM player_opp
        GROUP BY "playerId"
      )
      SELECT
        v."playerId", p.handle, p.country AS "playerCountry",
        v."opponentTeamId" AS "opponentId", opp.name AS "opponentName", opp.country AS "opponentCountry",
        v."mapsVs"::int AS "mapsVs",
        v."rtgVs", v."acsVs",
        ((t."rtgSum" - v."rtgVs" * v."mapsVs") / NULLIF(t."mapsTotal" - v."mapsVs", 0)) AS "normalRtg",
        ((t."acsSum" - v."acsVs" * v."mapsVs") / NULLIF(t."mapsTotal" - v."mapsVs", 0)) AS "normalAcs",
        (t."mapsTotal" - v."mapsVs")::int AS "baselineMaps"
      FROM vs_opp v
      JOIN totals t ON t."playerId" = v."playerId"
      JOIN players p ON p.id = v."playerId"
      JOIN teams opp ON opp.id = v."opponentTeamId"
      WHERE v."mapsVs" >= ${q.minMaps} AND (t."mapsTotal" - v."mapsVs") >= ${q.minMaps}
    `;

    const withDelta = rows.map((r) => ({
      player: { id: r.playerId, handle: r.handle, country: r.playerCountry },
      opponent: { id: r.opponentId, name: r.opponentName, country: r.opponentCountry },
      maps: r.mapsVs,
      baselineMaps: r.baselineMaps,
      ratingVs: r.rtgVs,
      normalRating: r.normalRtg,
      deltaRating: r.rtgVs - r.normalRtg,
      acsVs: r.acsVs,
      normalAcs: r.normalAcs,
      deltaAcs: r.acsVs - r.normalAcs,
    }));

    const filtered = q.search
      ? withDelta.filter(
          (r) =>
            r.player.handle.toLowerCase().includes(q.search!.toLowerCase()) ||
            (r.opponent.name ?? "").toLowerCase().includes(q.search!.toLowerCase()),
        )
      : withDelta;

    const sorted = filtered.sort((a, b) =>
      q.show === "overperform" ? b.deltaRating - a.deltaRating : a.deltaRating - b.deltaRating,
    );

    return NextResponse.json({
      show: q.show,
      minMaps: q.minMaps,
      totalMatchups: filtered.length,
      records: sorted.slice(0, q.limit),
    });
  });
}
