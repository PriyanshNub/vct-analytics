import { z } from "zod";
import { prisma } from "@/server/db";
import { limitSchema, regionSchema, yearSchema } from "@/server/params";
import { JOIN_MAP_AND_MATCH, regionFilter, sortDirection, yearFilter } from "@/server/sql";

export const killRecordsSchema = z.object({
  scope: z.enum(["map", "series"]).default("map"),
  sort: z.enum(["most", "fewest"]).default("most"),
  year: yearSchema,
  region: regionSchema,
  limit: limitSchema(50),
});

type Params = z.infer<typeof killRecordsSchema>;

type BaseRow = {
  playerId: number;
  handle: string;
  teamId: number | null;
  teamName: string | null;
  matchId: string;
  event: string | null;
  utcTimestamp: Date | null;
};
type MapRow = BaseRow & {
  opponentTeamName: string | null;
  mapName: string | null;
  kills: number;
  deaths: number | null;
};
type SeriesRow = BaseRow & { kills: bigint; deaths: bigint | null };

function toPlayerAndTeam(r: BaseRow) {
  return {
    player: { id: r.playerId, handle: r.handle },
    team: r.teamId ? { id: r.teamId, name: r.teamName } : null,
  };
}

async function mapRecords({ sort, year, region, limit }: Params) {
  const rows = await prisma.$queryRaw<MapRow[]>`
    SELECT
      pm."playerId", p.handle, pm."teamId", t.name AS "teamName",
      opp.name AS "opponentTeamName",
      pm."matchId", mp."mapName", m.event, m."utcTimestamp",
      pm."killsAll" AS kills, pm."deathsAll" AS deaths
    FROM player_map pm
    JOIN players p ON pm."playerId" = p.id
    ${JOIN_MAP_AND_MATCH}
    LEFT JOIN teams t ON pm."teamId" = t.id
    LEFT JOIN teams opp ON opp.id = (CASE WHEN pm."teamId" = m."team0Id" THEN m."team1Id" ELSE m."team0Id" END)
    WHERE pm."killsAll" IS NOT NULL ${yearFilter(year)} ${regionFilter(region)}
    ORDER BY pm."killsAll" ${sortDirection(sort === "fewest")}
    LIMIT ${limit}
  `;

  return rows.map((r) => ({
    ...toPlayerAndTeam(r),
    opponent: r.opponentTeamName,
    matchId: r.matchId,
    mapName: r.mapName,
    event: r.event,
    date: r.utcTimestamp,
    kills: r.kills,
    deaths: r.deaths,
  }));
}

async function seriesRecords({ sort, year, region, limit }: Params) {
  const rows = await prisma.$queryRaw<SeriesRow[]>`
    SELECT
      pm."playerId", p.handle, pm."teamId", t.name AS "teamName",
      pm."matchId", m.event, m."utcTimestamp",
      SUM(pm."killsAll")::bigint AS kills,
      SUM(pm."deathsAll")::bigint AS deaths
    FROM player_map pm
    JOIN players p ON pm."playerId" = p.id
    JOIN matches m ON pm."matchId" = m.id
    LEFT JOIN teams t ON pm."teamId" = t.id
    WHERE pm."killsAll" IS NOT NULL ${yearFilter(year)} ${regionFilter(region)}
    GROUP BY pm."playerId", p.handle, pm."teamId", t.name, pm."matchId", m.event, m."utcTimestamp"
    ORDER BY kills ${sortDirection(sort === "fewest")}
    LIMIT ${limit}
  `;

  return rows.map((r) => ({
    ...toPlayerAndTeam(r),
    matchId: r.matchId,
    event: r.event,
    date: r.utcTimestamp,
    kills: Number(r.kills),
    deaths: r.deaths !== null ? Number(r.deaths) : null,
  }));
}

export type KillRecord = {
  player: { id: number; handle: string };
  team: { id: number; name: string | null } | null;
  opponent?: string | null;
  matchId: string;
  mapName?: string | null;
  event: string | null;
  date: string | null;
  kills: number;
  deaths: number | null;
};

export async function getKillRecords(params: Params) {
  const records = params.scope === "map" ? await mapRecords(params) : await seriesRecords(params);
  return { scope: params.scope, sort: params.sort, records };
}
