import { cache } from "react";
import { groupBy } from "@/lib/group-by";
import { prisma } from "@/server/db";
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

/** One tab on the event page: a bracket if the labels allow, else a list. */
function buildStage(name: string, rows: MatchRow[]) {
  const matches: (BracketMatch & { roundLabel: string })[] = rows.map((m) => ({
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
  const isBracket = isBracketStage(name, matches.map((m) => m.roundLabel));

  return {
    name,
    isBracket,
    matches,
    columns: isBracket ? groupIntoColumns(matches) : null,
    edges: isBracket ? inferBracketEdges(matches) : null,
  };
}

/** Groups by stage, keeping first-seen (chronological) order. */
function buildStages(rows: MatchRow[]) {
  const byStage = groupBy(rows, (r) => r.seriesStage ?? "Other");
  return [...byStage].map(([name, matches]) => buildStage(name, matches));
}

function participatingTeams(rows: MatchRow[]) {
  const names = new Map<number, string>();
  for (const r of rows) {
    if (r.team0Id !== null) names.set(r.team0Id, r.team0Name ?? "Unknown");
    if (r.team1Id !== null) names.set(r.team1Id, r.team1Name ?? "Unknown");
  }
  return [...names].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

export const getEventDetail = cache(async function getEventDetail(id: number) {
  const [meta] = await prisma.$queryRaw<
    { event: string; eventSlug: string | null; region: string | null; isInternational: boolean | null }[]
  >`SELECT event, "eventSlug", region, "isInternational" FROM matches WHERE "eventId" = ${id} LIMIT 1`;
  if (!meta) return null;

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

  // Rows are sorted by date with undated matches last.
  const dates = rows.map((r) => r.utcTimestamp).filter((d): d is Date => d !== null);

  return {
    id,
    name: meta.event,
    slug: meta.eventSlug,
    region: meta.isInternational ? "International" : meta.region,
    startDate: dates[0] ?? null,
    endDate: dates.at(-1) ?? null,
    stages: buildStages(rows),
    participatingTeams: participatingTeams(rows),
  };
});

export type EventDetail = NonNullable<Awaited<ReturnType<typeof getEventDetail>>>;
