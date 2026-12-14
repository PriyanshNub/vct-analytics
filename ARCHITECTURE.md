# Code map

Where things live and how a request flows. Start here, then `DOCS.md` for
setup and data details.

## The pipeline, in one line

DuckDB snapshot → `etl/` (load, MPR, network stats) → Postgres ← `engine/` (C++
Glicko-2) → Next.js app (`src/`).

## Folders

```
src/
  app/          Routing only. Pages compose components; API routes are a few lines.
  server/       Code that only runs on the server.
    db.ts         Prisma client
    params.ts     Zod schemas, parseParams, parseId
    http.ts       queryRoute / detailRoute: the two API route shapes
    sql.ts        shared SQL fragments (year, region, active, joins)
    queries/      one file per feature: its input schema, SQL and result shape
  components/
    <feature>/    players, teams, stats, events, records, matchups, network, home, cards
    shared/       DataTable, controls, Page, EntityLink, StatCell, ...
    layout/       nav bar and theme
    ui/           shadcn primitives
  hooks/        useApi
  lib/          Pure functions, no database: gating, graph (BFS), bracket, radar, format
```

## Two request paths

**Server-rendered page** (`/players/[id]`, `/teams`, `/events`):

`page.tsx` → `server/queries/*` → Postgres → HTML. No HTTP call to its own API.

**Interactive page** (`/stats`, `/records`, `/nemesis`, ...):

component state → `buildUrl` → `useApi` → `route.ts` → `queryRoute` (Zod
validation) → `server/queries/*` → Postgres → JSON → `DataTable`.

Follow `/nemesis` first, it is the smallest complete example:
`app/nemesis/page.tsx` → `components/matchups/nemesis-view.tsx` →
`app/api/nemesis/route.ts` → `server/queries/nemesis.ts`.

## Adding an endpoint

1. In `server/queries/x.ts`, export a Zod schema and a query function.
2. In `app/api/x/route.ts`: `export const GET = queryRoute(schema, query);`
3. In the component: `useApi<Result>(buildUrl("/api/x", filters))`, then `DataTable`.

## Decisions worth being able to explain

| Decision | Why | Where |
|---|---|---|
| Missing stats are `{ value, available: false }`, never 0 | A zero would be a made-up number | `lib/gating.ts` |
| Raw SQL through `Prisma.sql` | Aggregates with `FILTER`, CTEs and window functions, with values still bound as parameters | `server/sql.ts` |
| `sortBy` goes through an allowlist | `ORDER BY` can't be a bound parameter | `server/queries/stats/sql.ts` |
| Sorting divides in SQL for "per map" views | Pagination happens in the database | same |
| Team maps are de-duplicated first | Five players per map would count it five times | `teamStats`, `queryTeams` |
| `kill_matrix` is unfolded in both directions | It stores one row per pair, not two | `head-to-head.ts` |
| Network leaderboard is precomputed, a path is not | All-pairs BFS is expensive, one BFS is cheap | `network.ts`, `lib/graph.ts` |
| Percentiles rather than z-scores on radar charts | Compare career averages with career averages | `lib/card-radar.ts` |
| `useApi` aborts superseded requests | A slow old response can't overwrite a new one | `hooks/use-api.ts` |
| `cache()` on profile queries | Metadata and page share one database read | `player-profile.ts` |
