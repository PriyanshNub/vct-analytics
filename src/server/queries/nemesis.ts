import { z } from "zod";
import { prisma } from "@/server/db";
import { limitSchema } from "@/server/params";
import { JOIN_MAP_AND_MATCH } from "@/server/sql";

export const nemesisSchema = z.object({
  show: z.enum(["overperform", "underperform"]).default("overperform"),
  minMaps: z.coerce.number().int().min(1).default(10),
  search: z.string().trim().max(100).optional(),
  limit: limitSchema(50),
});

type Params = z.infer<typeof nemesisSchema>;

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

/**
 * Each player's averages against one opponent vs. their averages against
 * everyone else. Career totals are computed once, and the vs-opponent slice
 * is subtracted out to get the "elsewhere" baseline, which avoids
 * re-averaging every other map for every pair. Both samples need minMaps.
 */
function queryMatchups(minMaps: number) {
  return prisma.$queryRaw<NemesisRow[]>`
    WITH player_opp AS (
      SELECT
        pm."playerId",
        (CASE WHEN pm."teamIdx" = 0 THEN m."team1Id" ELSE m."team0Id" END) AS "opponentTeamId",
        pm."ratingAll" AS rating,
        pm."acsAll"::float8 AS acs
      FROM player_map pm
      ${JOIN_MAP_AND_MATCH}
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
    WHERE v."mapsVs" >= ${minMaps} AND (t."mapsTotal" - v."mapsVs") >= ${minMaps}
  `;
}

function toRecord(r: NemesisRow) {
  return {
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
  };
}

export type NemesisRecord = ReturnType<typeof toRecord>;

export async function getNemesisRecords({ show, minMaps, search, limit }: Params) {
  const needle = search?.toLowerCase() ?? "";
  const matching = (await queryMatchups(minMaps))
    .map(toRecord)
    .filter(
      (r) =>
        r.player.handle.toLowerCase().includes(needle) || (r.opponent.name ?? "").toLowerCase().includes(needle),
    )
    .sort((a, b) => (show === "overperform" ? b.deltaRating - a.deltaRating : a.deltaRating - b.deltaRating));

  return { show, minMaps, totalMatchups: matching.length, records: matching.slice(0, limit) };
}
