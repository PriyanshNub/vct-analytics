import { cache } from "react";
import { prisma } from "@/lib/db";
import {
  normalizeRound,
  isBracketStage,
  inferBracketEdges,
  groupIntoColumns,
  type BracketMatch,
} from "@/lib/bracket";

type EventIndexRow = {
  eventId: number;
  event: string;
  eventSlug: string | null;
  region: string | null;
  regionCount: bigint;
  minDate: Date | null;
  maxDate: Date | null;
  matches: bigint;
  teams: bigint;
};

export async function getEventsIndex() {
  const rows = await prisma.$queryRaw<EventIndexRow[]>`
    WITH event_meta AS (
      SELECT
        "eventId", MIN(event) AS event, MIN("eventSlug") AS "eventSlug",
        MIN(region) AS region, COUNT(DISTINCT region)::bigint AS "regionCount",
        MIN("utcTimestamp") AS "minDate", MAX("utcTimestamp") AS "maxDate",
        COUNT(*)::bigint AS matches
      FROM matches
      WHERE "eventId" IS NOT NULL
      GROUP BY "eventId"
    ),
    event_teams AS (
      SELECT "eventId", COUNT(DISTINCT "teamId")::bigint AS teams
      FROM (
        SELECT "eventId", "team0Id" AS "teamId" FROM matches WHERE "eventId" IS NOT NULL
        UNION
        SELECT "eventId", "team1Id" AS "teamId" FROM matches WHERE "eventId" IS NOT NULL
      ) x
      WHERE "teamId" IS NOT NULL
      GROUP BY "eventId"
    )
    SELECT em.*, COALESCE(et.teams, 0) AS teams
    FROM event_meta em
    LEFT JOIN event_teams et ON et."eventId" = em."eventId"
    ORDER BY em."maxDate" DESC
  `;

  return rows.map((r) => ({
    id: r.eventId,
    name: r.event,
    slug: r.eventSlug,
    // A single non-null region means a domestic circuit; multiple
    // regions or an outright null means an international event (teams
    // from many regions, matches.region itself stored as NULL there —
    // confirmed during original data inspection).
    region: r.regionCount > 1 || r.region === null ? "International" : r.region,
    startDate: r.minDate,
    endDate: r.maxDate,
    matches: Number(r.matches),
    teams: Number(r.teams),
  }));
}

export type EventIndexEntry = Awaited<ReturnType<typeof getEventsIndex>>[number];

type MatchRow = {
  id: string;
  seriesStage: string | null;
  seriesRound: string | null;
  utcTimestamp: Date | null;
  team0Id: number | null;
  team1Id: number | null;
  team0Name: string | null;
  team1Name: string | null;
  score0: number | null;
  score1: number | null;
};

export const getEventDetail = cache(async function getEventDetail(id: number) {
  const meta = await prisma.$queryRaw<
    { event: string; eventSlug: string | null; region: string | null; isInternational: boolean | null }[]
  >`SELECT event, "eventSlug", region, "isInternational" FROM matches WHERE "eventId" = ${id} LIMIT 1`;
  if (meta.length === 0) return null;

  const rows = await prisma.$queryRaw<MatchRow[]>`
    SELECT
      m.id, m."seriesStage", m."seriesRound", m."utcTimestamp",
      m."team0Id", m."team1Id", t0.name AS "team0Name", t1.name AS "team1Name",
      m."score0", m."score1"
    FROM matches m
    LEFT JOIN teams t0 ON t0.id = m."team0Id"
    LEFT JOIN teams t1 ON t1.id = m."team1Id"
    WHERE m."eventId" = ${id}
    ORDER BY m."utcTimestamp" ASC NULLS LAST
  `;

  // Group into stages, preserving first-seen (chronological) order.
  const stageOrder: string[] = [];
  const byStage = new Map<string, MatchRow[]>();
  for (const r of rows) {
    const stage = r.seriesStage ?? "Other";
    if (!byStage.has(stage)) {
      stageOrder.push(stage);
      byStage.set(stage, []);
    }
    byStage.get(stage)!.push(r);
  }

  const stages = stageOrder.map((stageName) => {
    const stageMatches = byStage.get(stageName)!;
    const roundLabels = stageMatches.map((m) => m.seriesRound ?? "");
    const bracket = isBracketStage(stageName, roundLabels);

    const bracketMatches: (BracketMatch & { roundLabel: string })[] = stageMatches.map((m) => ({
      id: m.id,
      utcTimestamp: m.utcTimestamp,
      team0Id: m.team0Id,
      team1Id: m.team1Id,
      team0Name: m.team0Name,
      team1Name: m.team1Name,
      score0: m.score0,
      score1: m.score1,
      round: normalizeRound(m.seriesRound ?? ""),
      roundLabel: m.seriesRound ?? "",
    }));

    return {
      name: stageName,
      isBracket: bracket,
      matches: bracketMatches,
      columns: bracket ? groupIntoColumns(bracketMatches) : null,
      edges: bracket ? inferBracketEdges(bracketMatches) : null,
    };
  });

  const teamIds = new Set<number>();
  const teamNames = new Map<number, string>();
  for (const r of rows) {
    if (r.team0Id !== null) {
      teamIds.add(r.team0Id);
      if (r.team0Name) teamNames.set(r.team0Id, r.team0Name);
    }
    if (r.team1Id !== null) {
      teamIds.add(r.team1Id);
      if (r.team1Name) teamNames.set(r.team1Id, r.team1Name);
    }
  }

  const dates = rows.map((r) => r.utcTimestamp).filter((d): d is Date => d !== null);

  return {
    id,
    name: meta[0].event,
    slug: meta[0].eventSlug,
    region: meta[0].isInternational ? "International" : meta[0].region,
    startDate: dates.length ? new Date(Math.min(...dates.map((d) => d.getTime()))) : null,
    endDate: dates.length ? new Date(Math.max(...dates.map((d) => d.getTime()))) : null,
    stages,
    participatingTeams: [...teamIds]
      .map((tid) => ({ id: tid, name: teamNames.get(tid) ?? "Unknown" }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
});

export type EventDetail = NonNullable<Awaited<ReturnType<typeof getEventDetail>>>;
