# vct-analytics — Project Documentation

This document describes the project **as it actually exists in this
repository right now**, verified by reading the real code, schema,
migrations, and config files — not the original brief or `PLANNING.md`'s
proposal. Where the real implementation diverged from the plan, that's
called out explicitly rather than silently reconciled.

---

## 1. Project Overview

**vct-analytics** is a full-stack VCT (Valorant Champions Tour) esports
analytics website. It's a statistics and records database covering every
tier-1 VCT match since 2021 — player and team leaderboards, career
records, head-to-head/nemesis matchup analysis, a teammate-connectivity
graph, a tournament bracket viewer, downloadable stat cards, and a home
page of all-time "legacy tracker" rankings.

Its technical centerpiece is a **two-layer custom rating system**, built
from scratch rather than just displaying the source dataset's own
per-map `rating` column:

- **Layer 1 — Match Performance Rating (MPR)**: a weighted z-score
  formula computed per player per map (`etl/compute-mpr.ts`), blending
  ACS, ADR, KAST, K/D differential, and clutch performance into a single
  ~1.0-centered number.
- **Layer 2 — Glicko-2 career rating**: a standalone C++ engine
  (`engine/`) that runs the real Glickman Glicko-2 algorithm over every
  player's match history, using Layer 1's MPR to weight each map's
  outcome instead of plain win/loss, producing a career skill rating
  with a confidence interval (rating deviation) that updates over time.

The underlying data is a **static, read-only snapshot** (`vct-*.duckdb`,
downloaded from vct-reference.com) — the app never modifies it and is
built to tolerate a fresh snapshot being dropped in and re-ETL'd at any
time.

---

## 2. Architecture / Data Flow

Real, current flow — not the original plan (see divergences noted below
each stage):

```
┌─────────────────────────┐
│  vct-*.duckdb            │   Source snapshot, downloaded from
│  (read-only, gitignored) │   vct-reference.com. Never committed,
└────────────┬─────────────┘   never modified.
             │
             │  npm run etl  (etl/load.ts, via @duckdb/node-api)
             ▼
┌─────────────────────────────────────────┐
│  PostgreSQL — "source-mirrored" tables    │  Players, Teams upserted by
│  (players, teams, matches, maps, rounds,  │  natural id (never wiped —
│  player_map, kill_matrix, notables)       │  Glicko FKs into them).
│                                            │  Everything else: truncate
│                                            │  + reload each run.
│  + derived: player_team_stints            │  Rebuilt from freshly
│  (roster-over-time, gaps-and-islands SQL) │  loaded data every ETL run.
└────────────┬───────────────────────────────┘
             │
             │  npm run mpr  (etl/compute-mpr.ts)
             ▼
┌─────────────────────────────────────────┐
│  player_map.mprAll / mprAtk / mprDef      │  Weighted z-score formula,
│  written back onto the same rows          │  gated strictly on
│                                            │  maps.performanceAvailable.
└────────────┬───────────────────────────────┘
             │
             │  ./engine/build/glicko_engine  (C++, libpqxx)
             ▼
┌─────────────────────────────────────────┐
│  glicko_rating_history  (one row per      │  Standard Glicko-2, one
│  player per event/rating-period)          │  rating period = one event,
│  players.currentGlicko*  (denorm cache)   │  outcome weighted 70/30 by
│                                            │  result/MPR when available.
└────────────┬───────────────────────────────┘
             │
             │  npm run network  (etl/compute-network.ts, independent batch job —
             │  not part of the original phased plan; added later at explicit request)
             ▼
┌─────────────────────────────────────────┐
│  network_stats  (per player, per era)     │  BFS/Dijkstra over the
│                                            │  teammate graph, precomputed
│                                            │  (all-pairs shortest path
│                                            │  is too expensive per-request).
└────────────┬───────────────────────────────┘
             │
             │  Prisma Client + raw $queryRaw SQL (driver adapter: @prisma/adapter-pg)
             ▼
┌─────────────────────────────────────────┐
│  Next.js 16 App Router                    │  API routes (src/app/api/**)
│  - REST-shaped API routes                 │  return gated {value,
│  - Server Component pages (call query     │  available} JSON. Pages call
│    functions directly, no self-fetch)     │  the same query functions
│  - Client Components for interactive      │  directly server-side —
│    filter/sort/search UI                  │  never fetch their own API
│                                            │  over HTTP.
└────────────┬───────────────────────────────┘
             │
             ▼
        Browser (React 19)
```

### Divergences from `PLANNING.md`

- **`teamId` denormalization on `PlayerMapStat`**: proposed and approved
  mid-planning (before Phase 1 build started), not in the original
  8-table 1:1 mirror concept. Implemented from the start of the real
  schema.
- **`NetworkStats` model and `/network` page**: not in the original
  phased plan at all. Added later at explicit user request from a
  reference-site screenshot, as its own batch job
  (`etl/compute-network.ts`) and its own migration
  (`20260904101422_network_stats`, later amended by
  `20260904102006_network_teammate_count` once the "Tm" column's real
  meaning was reverse-engineered against the reference site).
- **Prompt 15 (head-to-head player compare) was explicitly skipped** by
  the user in favor of two different, reference-site-inspired features
  instead: **Head-to-Head Stomps** (`/head-to-head`) and **Nemesis**
  (`/nemesis`) — cross-team kill-differential and per-opponent
  over/underperformance leaderboards, not a two-player side-by-side
  compare tool.
- **Events/bracket view (`PLANNING.md` §5's "biggest real gap")**: the
  plan floated two options — best-effort auto-layout vs. hand-authored
  per-event config. The real implementation took a third approach not
  listed in the plan: bracket edges are inferred from **team
  progression** (a team's chronologically next match within a bracket
  stage), not from parsing `seriesRound` label semantics or manual
  config — see `src/lib/bracket.ts`. Malformed/non-bracket stage shapes
  (Swiss, group play) fall back to a plain grouped match list rather
  than forcing an incorrect bracket render.
- **Additional pages beyond the original phase list**: `/rankings`
  (top-10 teams per region), `/events` + `/events/:id` (bracket view),
  and the home page (`/`) rebuilt as an "All-Time Legacy Tracker" with
  16 top-10 leaderboard cards — none of these were in the original
  8-feature phase plan; all were added later against fresh reference-
  site screenshots.
- **Card radar chart scoring**: originally implemented as a z-score
  scaled by 15 (`score = 50 + z*15`), compared against the *per-map*
  population rather than the population of *players' own career
  averages* — a grain mismatch that compressed nearly every player
  toward a mediocre-looking middle regardless of real rank. Rewritten
  to true percentile rank (Postgres `PERCENT_RANK()`) against the
  correct population grain. Not a `PLANNING.md` item at all (cards are
  Phase 3 in the plan; their internal scoring method was never
  specified there).

---

## 3. Tech Stack — What's Used Where

| Technology | Where it's actually used |
|---|---|
| **Next.js 16** (App Router) | The entire frontend + API layer — `src/app/**`. Node.js runtime forced on every API route (not Edge — the Postgres driver isn't Edge-compatible). |
| **React 19** | All components. |
| **TypeScript** | Everything in `src/`, `etl/`. |
| **Prisma 7** (`@prisma/client`, `prisma`) | Schema definition (`prisma/schema.prisma`), migrations, and the typed client used for simple CRUD-shaped reads (`prisma.player.findUnique`, etc.). |
| **`@prisma/adapter-pg`** | The required Prisma 7+ driver adapter — every `PrismaClient` construction (`src/lib/db.ts`, and each ETL script) wraps a `pg` connection through this instead of Prisma's old built-in connector. |
| **`pg`** | The actual Postgres driver underneath `@prisma/adapter-pg`. |
| **Raw `prisma.$queryRaw`/`$queryRawUnsafe`** | The majority of real query logic — every stats/records/leaderboard/card endpoint hand-writes SQL (CTEs, window functions, `FILTER (WHERE ...)`) rather than using Prisma's query builder, because the aggregations needed (gated averages, percentile ranks, team-grain dedup) aren't expressible in it. |
| **`@duckdb/node-api`** | `etl/load.ts` only — reads the source `.duckdb` file read-only. Not used anywhere in the running app. |
| **Zod** | Every API route's query-param validation (`src/lib/validation.ts` + route-specific schemas) — bad input becomes a `400`, never an unvalidated raw-SQL risk. |
| **TanStack Table v8** (`@tanstack/react-table`) | `/stats` page (`stats-table.tsx`) — the big sortable player/team stats table. Pinned to v8 (v9 is a rewrite, deliberately avoided). |
| **Recharts** | `rating-chart.tsx` (player profile Glicko-2 history line chart). |
| **`next/og` `ImageResponse`** | Downloadable player/team card generation (`src/app/api/card/player/[id]/route.tsx`, `.../team/[id]/route.tsx`) — Satori-based image rendering, built into Next.js; **no `@vercel/og` package is installed or needed**. |
| **`@base-ui/react`** | The primitive underneath every `src/components/ui/*` shadcn component (Button, Tabs, Tooltip, etc.) — **not Radix**, despite shadcn's typical association with Radix. Uses a `render` prop for polymorphism, not `asChild`. |
| **`shadcn` (CLI)** | Dev-time component scaffolding tool (`components.json`, style `base-nova`) — not a runtime dependency of the app itself beyond the generated `ui/` components. |
| **`class-variance-authority`, `cn`** | Component variant styling (button/badge variants, etc.), the standard shadcn pattern. |
| **Tailwind CSS v4** | All styling, CSS-first config in `src/app/globals.css` (no `tailwind.config.js`). Includes a full light/dark token set (`:root` / `.dark`). |
| **`next-themes`** | Light/dark/system theme switching (`theme-provider.tsx`, `theme-toggle.tsx`). |
| **`lucide-react`** | Icons (e.g. the sun/moon theme toggle). |
| **`tw-animate-css`** | Small animation utility classes, imported alongside Tailwind. |
| **C++20** | `engine/` — the Glicko-2 rating engine. Standalone, no Node/TS dependency. |
| **CMake** | Builds the C++ engine (`engine/CMakeLists.txt`). |
| **libpqxx** | The C++ engine's Postgres client (`engine/src/Database.cpp`) — all of the engine's SQL reads/writes. Falls back to a manual Homebrew include/lib path if no CMake-config install of libpqxx is found. |
| **`tsx`** | Runs the TypeScript ETL/batch scripts directly (`npm run etl`, `npm run mpr`, `npm run network`) without a separate compile step. |
| **`dotenv`** | Loads `.env` for the ETL scripts and `prisma7.config.ts` (Prisma 7 doesn't auto-load `.env` itself — see the comment at the top of `.env`). |
| **ESLint 9** (flat config, `eslint-config-next`) | Linting for the whole `src/` + `etl/` tree. |
| **Docker Compose** | Local Postgres 16 only (`docker-compose.yml`) — a single `postgres:16-alpine` service, nothing else. |

---

## 4. Folder Structure

```
vct-analytics/
├── vct-e6a3b39d.duckdb       # Source snapshot. GITIGNORED — not in the repo,
│                              # must be downloaded separately (see §7).
├── docker-compose.yml         # Local Postgres 16 only.
├── prisma/
│   ├── schema.prisma           # The real, current schema — see §6.
│   └── migrations/              # 3 migrations: init, network_stats,
│                                  # network_teammate_count.
├── prisma7.config.ts           # Prisma 7's config file (replaces the old
│                                 # `datasource`/env-loading behavior in
│                                 # schema.prisma; loads dotenv explicitly).
├── etl/
│   ├── load.ts                  # Main ETL: duckdb -> Postgres, all 8
│                                 # source tables + derived player_team_stints.
│   ├── compute-mpr.ts            # Layer 1: writes player_map.mprAll/Atk/Def.
│   ├── compute-network.ts        # Teammate-graph batch job -> network_stats.
│   └── README.md                 # How to run each script, what each does.
├── engine/                      # Layer 2 — standalone C++ Glicko-2 engine.
│   ├── CMakeLists.txt
│   ├── src/
│   │   ├── Glicko2.hpp/.cpp        # The algorithm, no DB dependency.
│   │   ├── Database.hpp/.cpp       # All SQL (libpqxx), separate from the math.
│   │   └── main.cpp                # Orchestrates the period-by-period run.
│   ├── build/                    # GITIGNORED — cmake output, built locally.
│   └── README.md                 # Algorithm writeup, build/run instructions.
├── src/
│   ├── app/
│   │   ├── layout.tsx             # Root layout: fonts, ThemeProvider, SiteNav.
│   │   ├── page.tsx                # Home page ("All-Time Legacy Tracker").
│   │   ├── globals.css             # Tailwind v4 CSS-first config + theme tokens.
│   │   ├── players/, teams/, stats/, maps/, records/, events/,
│   │   │   network/, rankings/, head-to-head/, nemesis/    # One folder per page,
│   │   │                                                    # each a page.tsx
│   │   │                                                    # (+ [id]/page.tsx
│   │   │                                                    #  for detail pages).
│   │   └── api/
│   │       ├── players/, teams/, stats/, records/kills/, records/maps/,
│   │       │   events/, network/, network/path/, head-to-head/,
│   │       │   nemesis/, home/                              # REST-shaped
│   │       │                                                # route.ts handlers.
│   │       └── card/player/[id]/, card/team/[id]/            # route.tsx
│   │                                                          # (ImageResponse,
│   │                                                          #  JSX needs .tsx).
│   ├── components/
│   │   ├── ui/                     # shadcn-generated primitives (Button, Card,
│   │   │                            # Table, Tabs, Badge, Input, Tooltip).
│   │   ├── *-view.tsx               # One client component per page's
│   │   │                            # interactive filter/sort/search body
│   │   │                            # (stats-table, kill-records-view,
│   │   │                            #  map-records-view, head-to-head-view,
│   │   │                            #  nemesis-view, network-view,
│   │   │                            #  rankings-view, home-view,
│   │   │                            #  players-index-view, teams-index-view,
│   │   │                            #  events-view).
│   │   ├── bracket-view.tsx          # SVG-based deterministic bracket renderer.
│   │   ├── stage-match-list.tsx      # Non-bracket / fallback match list.
│   │   ├── card-radar-chart.tsx      # Radar chart SVG for player/team cards.
│   │   ├── rating-chart.tsx          # Recharts Glicko-2 history line chart.
│   │   ├── stat-cell.tsx             # Renders {value, available} as a number
│   │   │                              # or "—" — the one gating UI primitive.
│   │   ├── filter-pill.tsx           # Shared Pill/FilterRow building blocks.
│   │   ├── record-filters.tsx        # Year/Region filter panel (shared,
│   │   │                              # exports the canonical YEARS/REGIONS
│   │   │                              # lists used everywhere).
│   │   ├── az-jump-nav.tsx           # A-Z anchor nav for /players, /teams.
│   │   ├── site-nav.tsx              # Top nav bar + brand + theme toggle.
│   │   └── theme-provider.tsx, theme-toggle.tsx
│   ├── lib/
│   │   ├── db.ts                    # Prisma Client singleton (dev-mode safe).
│   │   ├── gating.ts                 # The {value, available} gating contract.
│   │   ├── validation.ts             # Shared Zod schemas (pagination, year,
│   │   │                              # region, sortDir) + parseParams().
│   │   ├── sql-filters.ts            # regionFilterSql/yearFilterSql — the one
│   │   │                              # shared SQL translation for those filters.
│   │   ├── api-response.ts           # handleApiRoute() — uniform error->JSON.
│   │   ├── format.ts                 # formatNumber/Decimal/Percent/Date,
│   │   │                              # countryFlag() emoji conversion.
│   │   ├── agent-roles.ts            # Static Valorant agent -> role map.
│   │   ├── bracket.ts                # Round-label normalization + team-
│   │   │                              # progression edge inference for /events.
│   │   ├── card-radar.ts             # Radar chart polygon math + pctTo100().
│   │   ├── card-fonts.ts             # Loads Inter .woff bytes for Satori.
│   │   ├── utils.ts                  # shadcn's cn() re-export point.
│   │   └── queries/                  # Server-Component-callable query
│   │       │                          # functions, shared by pages AND their
│   │       │                          # matching API routes (no self-fetch).
│   │       ├── players.ts, teams.ts            # Index-page listing queries.
│   │       ├── player-profile.ts, team-profile.ts  # Single-entity profile queries.
│   │       ├── player-card.ts, team-card.ts     # Downloadable-card data + percentiles.
│   │       └── events.ts                        # Events index + bracket detail.
│   ├── assets/fonts/                 # Inter-Regular.woff, Inter-Bold.woff
│   │                                  # (extracted from @fontsource/inter,
│   │                                  #  the package itself is not installed).
│   └── generated/prisma/             # GITIGNORED — Prisma Client output,
│                                      # regenerated by `npx prisma generate`.
├── PLANNING.md                 # Original schema/architecture proposal.
├── API.md                      # API reference, kept up to date with the real routes.
└── CLAUDE.md, AGENTS.md         # AI-assistant instructions, not app docs.
```

---

## 5. Features — What's Actually Built vs. Planned

Going through the original phased brief, plus everything added beyond it:

| Feature | Status | Notes |
|---|---|---|
| Schema + ETL from `.duckdb` | **Fully working** | `etl/load.ts` — all 8 source tables mirrored, `player_team_stints` derived, idempotent (safe to re-run against a fresh snapshot). |
| Layer 1 — Match Performance Rating | **Fully working** | `etl/compute-mpr.ts`, gated strictly on `performanceAvailable`. |
| Layer 2 — Glicko-2 engine | **Fully working** | C++ engine, verified run: 112 periods, 1,226 players, 364,160 games, ~2s runtime (per `engine/README.md`). |
| REST API | **Fully working**, larger than originally scoped | Far more routes exist than the original brief listed (see §3's route list) — `/api/home`, `/api/events*`, `/api/head-to-head`, `/api/nemesis`, `/api/network*` were all added later. |
| Player profile + Glicko rating chart | **Fully working** | `/players/[id]`, `rating-chart.tsx` — confirmed the `PLANNING.md` §4 "partial data" indicator is fully implemented: segments with `usedMprWeighting=false` render dashed, the tooltip shows "Partial MPR data this period," and a caption explains the convention. |
| `/stats` (sortable player/team table) | **Fully working**, substantially expanded | Totals/Per Map/Per Series/Per Round views; Standard/Multi&Clutch/Advanced stat sets; Show Players/Teams toggle; Season/Region/Role/Agent/Side filters; Active-last-12mo toggle; real pagination. None of the filter richness beyond the original "sortable table" concept was in the original brief. |
| `/records` (kill records) + `/maps` (map records) | **Fully working** | Split into two pages: Kill Records (most/fewest kills, map & series scope) and Map Records (longest map/series, dominance). |
| Team profile page | **Fully working** | `/teams/[id]` — roster (with the documented "most recent stint" approximation), recent matches, map win rates. |
| Head-to-head compare (original Prompt 15) | **Not built — explicitly skipped** | User directive: "leave that prompt15 head to head." Replaced by two different features instead (next row). |
| Head-to-Head Stomps / Nemesis | **Fully working** | Not in the original plan at all — built from separate reference-site screenshots after Prompt 15 was skipped. |
| Downloadable player/team cards | **Fully working** | `next/og` `ImageResponse` PNGs. Radar chart scoring was buggy (z-score against the wrong population grain) until fixed to true percentile rank — now verified against known players/teams. |
| Events + tournament bracket view | **Fully working**, with an honest scope cut | Bracket edges inferred from team progression, not source data (none exists) or manual config. Verified against Valorant Masters London 2026 and a single-elim event; malformed shapes fall back to a plain list. **Prize/points distribution is deliberately not built** — no such data exists anywhere in the source schema. |
| Network / teammate graph | **Fully working**, not in original plan | `/network` — leaderboard of "closest to everyone" players (BFS/Dijkstra over the teammate graph) + a live two-player path finder, with Teams badges (a player's own career org history, not their teammates'). |
| Rankings page | **Fully working**, not in original plan | `/rankings` — top 10 teams by rating in each of 5 regions, reusing `/api/stats`' team-mode query rather than new backend code. |
| Home page ("All-Time Legacy Tracker") | **Fully working**, not in original plan | Replaces the original scaffold entirely — 16 top-10 leaderboard cards (Volume + Efficiency sections) across Players/Teams and 3 era filters. |
| Light/dark mode | **Fully working**, not in original plan | `next-themes`, full token set already present in the shadcn scaffold. |
| Search (Players/Teams index pages) | **Fully working**, not in original plan | Client-side filter over the already-fetched full list. |

**Nothing found in the current codebase is hardcoded/stubbed placeholder
data** — every page reads from real Postgres queries. The closest thing
to a "gap" is the deliberately-undone items above (head-to-head compare,
bracket prize tables), which are omissions by design, not stubs.

---

## 6. Database

### Does it still match `PLANNING.md`?

**Yes, closely** — the real `prisma/schema.prisma` matches the plan's
proposed schema almost field-for-field, including all naming, gating
comments, and index choices. The differences:

- `teamId` on `PlayerMapStat` (approved addition before Phase 1 started,
  described in the plan's own §1 as a deliberate denormalization — so
  technically part of the plan, not a later divergence).
- The whole `NetworkStats` model is **not in `PLANNING.md` at all** — a
  clean addition on top of the planned schema, via its own migrations.

### Model summary (as implemented)

**Source-mirrored (1:1 with the 8 DuckDB tables):**

| Model | Purpose |
|---|---|
| `Player` | Core player identity + a denormalized cache of their current Glicko-2 state (`currentGlickoRating/RD/volatility`, written by the C++ engine). |
| `Team` | Core team identity. |
| `Match` | One row per series (`id` is the source's string match id). Carries event/stage/round labels, teams, final score, region, timestamp. |
| `Map` | One row per map within a match (`matchId, gameId` composite key). Carries the two coverage flags `performanceAvailable`/`economyAvailable` that gate almost everything downstream. |
| `Round` | One row per round within a map. `side`/`outcome`/`winnerTeam` always populated regardless of the coverage flags; `loadoutT0/T1`/`bankT0/T1` gated by `economyAvailable`. |
| `PlayerMapStat` (`player_map`) | The core stat-line grain: one row per player per map. All/Atk/Def variants for rating, ACS, ADR, kills, deaths, assists, FK, FD, KAST, HS%. Multi-kill counts, clutch counts. Also holds Layer 1's `mprAll/mprAtk/mprDef`. |
| `KillMatrixEntry` (`kill_matrix`) | One row per (rowPlayer, colPlayer) pair per map — reciprocal-direction kills/deaths/OP-kills/FK encoded in one row per pair, not two. |
| `NotableEvent` (`notables`) | Multi-kill and clutch event log, display-only (`opponents` is raw JSON). |

**Derived (built by batch jobs, no 1:1 source table):**

| Model | Purpose |
|---|---|
| `PlayerTeamStint` | Roster-over-time, derived by a gaps-and-islands SQL pass in `etl/load.ts` over `player_map`. |
| `GlickoRatingHistory` | One row per player per rating period (= one event), written by the C++ engine. |
| `NetworkStats` | One row per player per era (`"all"` / `"2023+"`), written by `etl/compute-network.ts` — shortest-path stats over the teammate graph. |

---

## 7. How to Run This Locally, From Scratch

Assumes a clean Mac with **nothing project-specific installed**. Follow
in order; each step includes how to verify it worked before moving on.

### 7.1 Prerequisites

```bash
# Node.js — Next.js 16 requires Node >= 18.18 (20.9+ recommended).
# This repo has no explicit `engines` field in package.json; it was
# developed against a recent Node (v25 in the dev environment this
# document was written from). Install via nvm or Homebrew:
brew install node

# Docker runtime for local Postgres. On Mac, either Docker Desktop or
# Colima both work — this project only needs `docker compose` to work,
# it doesn't care which runtime provides it.
brew install colima docker docker-compose
colima start

# C++ toolchain for the Glicko-2 engine:
brew install cmake libpqxx
```

Verify:
```bash
node -v            # should print v18.18+ (ideally v20+)
docker compose version
cmake --version
```

### 7.2 Clone and install JS dependencies

```bash
git clone <repo-url> vct-analytics
cd vct-analytics
npm install
```
Verify: `node_modules/` exists, `npm install` exited without error.

### 7.3 Get the source dataset

**The `.duckdb` file is not in this repository** (gitignored on purpose —
it's a redownloadable third-party snapshot, not project source). Download
a `vct-*.duckdb` snapshot from vct-reference.com's dataset page and place
it in the repo root (same directory as `package.json`):

```bash
# after downloading, e.g.:
mv ~/Downloads/vct-e6a3b39d.duckdb ./
```
The ETL auto-discovers any single `vct*.duckdb` file in the project root.
If you have more than one, or keep it elsewhere, set `DUCKDB_PATH`
explicitly (see §8).

Verify: `ls vct*.duckdb` shows exactly one file.

### 7.4 Set up environment variables

```bash
cat > .env <<'EOF'
DATABASE_URL="postgresql://vct:vct_dev_password@localhost:5432/vct_analytics?schema=public"
EOF
```
(This matches `docker-compose.yml`'s credentials exactly — no changes
needed unless you edit that file too.)

### 7.5 Start Postgres

```bash
docker compose up -d
```
Verify:
```bash
docker compose ps                 # postgres service should show "healthy"
docker exec vct-analytics-postgres pg_isready -U vct -d vct_analytics
# -> "accepting connections"
```

### 7.6 Run migrations

```bash
npx prisma migrate deploy
```
Verify: it prints `3 migrations found ... applied` (or "already in
sync" on a re-run) with no errors. Optionally inspect:
```bash
npx prisma studio   # opens a DB browser at localhost:5555 — tables should exist but be empty
```

### 7.7 Generate the Prisma Client

```bash
npx prisma generate
```
This writes `src/generated/prisma/` (gitignored — must be regenerated
after every fresh clone). Verify: the folder exists and contains
`client/index.js` or similar.

### 7.8 Run the ETL

```bash
npm run etl
```
This reads the `.duckdb` file and loads all 8 tables into Postgres, then
derives `player_team_stints`. Takes well under a minute at this dataset's
size. Verify: the script prints a per-table row-count summary ending in
a source-vs-target sanity check with no mismatches. Spot-check:
```bash
npx prisma studio   # players/teams/matches tables should now have rows
```

### 7.9 Compute Layer 1 (Match Performance Rating)

```bash
npm run mpr
```
Verify: no errors; `player_map.mprAll` should now be populated for rows
where `performanceAvailable = true`. Spot-check via `prisma studio` or:
```bash
docker exec -it vct-analytics-postgres psql -U vct -d vct_analytics \
  -c 'SELECT COUNT(*) FROM player_map WHERE "mprAll" IS NOT NULL;'
```

### 7.10 Build and run the C++ Glicko-2 engine (Layer 2)

```bash
cmake -B engine/build -S engine
cmake --build engine/build
```
Verify: `engine/build/glicko_engine` exists and is executable.

```bash
export DATABASE_URL="postgresql://vct:vct_dev_password@localhost:5432/vct_analytics?schema=public"
./engine/build/glicko_engine
```
Verify: it prints a summary like `"112 periods, 1226 players ever rated,
... games processed"` with a runtime of a few seconds, no errors. Spot-
check:
```bash
docker exec -it vct-analytics-postgres psql -U vct -d vct_analytics \
  -c 'SELECT COUNT(*) FROM glicko_rating_history;'
# should be a few thousand rows, not zero
```

### 7.11 (Optional) Compute the teammate network

Not required for the core app to function, but powers `/network`:
```bash
npm run network
```
Verify: `network_stats` table has rows (`playerId, era` pairs for both
`"all"` and `"2023+"`).

### 7.12 Start the dev server

```bash
npm run dev
```
Verify: it prints `Ready in <N>ms` and `Local: http://localhost:3000`.
Open that URL — the home page should show real leaderboard data (e.g.
career kill leaders), not an empty/error state. Spot-check a few other
pages: `/players`, `/stats`, `/players/9` (TenZ, if the dataset still
contains that id), `/events`.

### 7.13 If something's stale mid-development

This project uses Turbopack (`next dev`'s default in Next 16). If you
edit a file and the browser/API keeps serving old behavior that doesn't
match the code on disk, kill and restart the dev server — a stale
Turbopack compile cache was observed multiple times during this
project's development and a restart always resolved it (not a code bug,
a tooling quirk):
```bash
# find and kill the process on :3000, then:
npm run dev
```

---

## 8. Environment Variables

The **only** environment variable read anywhere in the running
application or its build/ETL scripts:

| Variable | Used by | Purpose | Where to get/set it |
|---|---|---|---|
| `DATABASE_URL` | `src/lib/db.ts` (app), `etl/load.ts`, `etl/compute-mpr.ts`, `etl/compute-network.ts`, the C++ engine (read directly from the shell environment, not a `.env` file — libpq reads it natively) | Postgres connection string, standard `postgresql://user:pass@host:port/db?schema=public` format | For local dev, matches `docker-compose.yml`'s hardcoded credentials exactly: `postgresql://vct:vct_dev_password@localhost:5432/vct_analytics?schema=public`. For production, this must point at a hosted Postgres instance (see §9). |

One more, ETL-specific, **optional** variable:

| Variable | Used by | Purpose | Default if unset |
|---|---|---|---|
| `DUCKDB_PATH` | `etl/load.ts` only | Overrides where the ETL looks for the source `.duckdb` snapshot | Auto-discovers a single `vct*.duckdb` file in the project root; throws a clear error if zero or multiple candidates are found without this being set |

`NODE_ENV` is read once (`src/lib/db.ts`, to decide whether to cache the
Prisma Client singleton on `globalThis` for dev-mode hot-reload safety)
but this is set automatically by Next.js/Node tooling, never something a
developer sets by hand.

There is **no `.env.example` file in this repository** — `.env` itself
is gitignored, and the only file present is the real `.env` (containing
the local dev database URL, which is not a secret since it's just the
docker-compose default credentials).

---

## 9. Deployment Assessment (Vercel)

**Assessment only — nothing below has been deployed or configured.**

### Deploys cleanly to Vercel as-is

The Next.js app itself — `src/app/**` (both pages and API routes) —
is a standard Next.js 16 App Router project with no Vercel-incompatible
API usage found (no Node-native filesystem/child-process code in the
request path, other than `card-fonts.ts` reading two `.woff` files from
disk at request time via `readFile`, which works fine in a standard
Node.js serverless/runtime function — just confirm the API routes stay
on the **Node.js runtime**, not `edge`, since `pg`/`@prisma/adapter-pg`
require it; nothing in the code currently opts into the Edge runtime,
so this is the default and correct state already).

### Does NOT run on Vercel — needs a different approach

1. **PostgreSQL.** Vercel doesn't host a persistent Postgres server
   itself. `docker-compose.yml`'s local Postgres needs to be replaced
   with a hosted provider (Neon, Supabase, Railway, or Vercel's own
   Postgres integration, which is itself Neon-backed) before deploying.
   `DATABASE_URL` in Vercel's project environment variables would point
   at that hosted instance instead of `localhost`.

2. **The C++ Glicko-2 engine.** This is a compiled native binary
   (`engine/build/glicko_engine`) meant to run as a one-off batch job
   with a long-lived Postgres connection — fundamentally not something
   Vercel's serverless function model runs (no persistent compute, no
   arbitrary binary execution, and Vercel Functions don't support
   linking a C++ binary against `libpqxx` at all). Realistic options,
   roughly in order of how much they'd change the project:
   - **Run it manually or on a schedule, outside Vercel entirely** — a
     small VM (a $5-6/mo box, or a free-tier VM on Fly.io/Render/Oracle
     Cloud), triggered by cron, that pulls the same `DATABASE_URL` and
     runs the existing binary unchanged whenever a fresh rating
     computation is needed. Least implementation work, but adds a
     second piece of infrastructure to operate.
   - **A scheduled job on a platform built for this** (e.g. GitHub
     Actions on a cron trigger, which can build the C++ binary fresh
     each run and connect out to the hosted Postgres) — no persistent
     server to maintain, but each run pays a cold build cost, and GitHub
     Actions' network egress to a database has provider-specific
     considerations to check.
   - **Rewrite the rating computation in TypeScript/Node** so it can run
     as a Vercel Cron-triggered serverless function alongside everything
     else — the biggest lift (reimplementing the whole Glicko-2 +
     database layer), but collapses the deployment story to one
     platform. Not recommended as a first move; the C++ implementation
     is tested and documented (`engine/README.md`'s verified-run
     numbers) — a rewrite risks silently changing the math.
   - The same three options apply to `etl/load.ts` and
     `etl/compute-mpr.ts`/`compute-network.ts` too, though those are
     lighter (already Node/TS) and more plausibly convertible into a
     Vercel Cron job or GitHub Action directly, without a rewrite.

3. **The source `.duckdb` file.** Not part of the running app at all —
   only the ETL step needs it, and only at ETL-run time, not at request
   time. Wherever the ETL ends up running (see above), that's where the
   file needs to live; it should never be bundled into the Vercel
   deployment itself (it's gitignored, and there's no reason to change
   that for deployment).

### Hardcoded localhost / dev-only assumptions found in the code

- `docker-compose.yml`'s Postgres credentials (`vct` / `vct_dev_password`
  / `vct_analytics`) are dev-only defaults, not meant for production —
  standard practice, just noting they must not be reused verbatim for a
  real deployment's database credentials.
- `.env`'s `DATABASE_URL` literally contains `localhost:5432` — this is
  the only place a "localhost" assumption exists, and it's exactly the
  variable that's expected to change per-environment; nothing in
  application code hardcodes `localhost` beyond this config value.
- `engine/README.md`'s run instructions `export DATABASE_URL=...` also
  show the local connection string as the example — same variable,
  same expected override, not a code issue.
- No hardcoded absolute file paths were found in application code.
  `card-fonts.ts` uses `process.cwd()` + a relative path
  (`src/assets/fonts/...`), which is portable across environments
  including Vercel's build output.
- No other `localhost`/dev-only assumptions were found in `src/` or
  `etl/`.

### Decisions needed before deployment is possible (not implementation steps)

- Which hosted Postgres provider, and what tier/connection-pooling mode
  (`@prisma/adapter-pg` + serverless functions means many short-lived
  connections — this needs a pooler like PgBouncer or a provider's
  built-in equivalent, a decision Vercel + hosted Postgres deployments
  commonly require regardless of this specific project).
- Where the C++ engine (and the ETL scripts) will actually run on an
  ongoing basis, and how often — is a fresh `.duckdb` snapshot expected
  periodically (requiring the whole ETL → MPR → Glicko pipeline to
  re-run on a schedule), or is this a one-time load with an effectively
  static dataset going forward? This determines which of the three
  options above makes sense.
- Whether the source `.duckdb` file re-download/refresh is a manual
  step a person does, or something that should itself be automated —
  not decided or implemented either way currently.
- Budget/complexity tolerance for a second piece of infrastructure
  (a VM or scheduled job runner) beyond Vercel, since the C++ engine
  can't be avoided without a rewrite.

---

## 10. Known Issues / TODOs

Gathered from what's actually verifiable in the code — not speculation.

- ~~`API.md` is stale~~ — **fixed.** `API.md` has been rewritten to
  match the real current routes (it previously documented an older,
  smaller `/api/stats` missing `International`/`show`/`side`/`role`/
  `agent`/`active`, and didn't mention `/api/events*`, `/api/head-to-
  head`, `/api/nemesis`, `/api/network*`, `/api/home`, `/api/players/
  lookup`, or the card routes at all).
- ~~`explore.sql` was an empty, unreferenced scratch file~~ — **fixed**
  (removed; it was 0 bytes, not part of any real workflow).
- **No automated tests exist anywhere in the repository** — no test
  runner is configured in `package.json`, no `*.test.ts`/`*.spec.ts`
  files were found. All verification described in this project's history
  was manual (cross-checking computed numbers against the reference
  site's real displayed values, or against previously-established facts
  like known player records).
- **Turbopack dev-server staleness**: encountered multiple times during
  development (a compiled route serving stale logic that no longer
  matched the source file on disk, sometimes over an hour after the
  edit). Always resolved by killing and restarting `next dev`; root
  cause not identified beyond "a Turbopack caching quirk," and no
  workaround beyond restarting was found necessary.
- ~~No CI configuration~~ — **fixed.** Added
  `.github/workflows/ci.yml`: on every push to `main` and every PR, it
  runs `npx prisma generate` (schema-only, no live database needed) then
  `tsc --noEmit` and `eslint`. It does **not** run the ETL, the C++
  engine, or anything requiring a live Postgres/`.duckdb` file — those
  need real infrastructure this CI job doesn't have, so this only
  guards the TypeScript/lint layer, not full-stack correctness.
- **`engine/build/` is gitignored**, meaning the compiled Glicko-2
  binary is never committed — this is correct practice for a build
  artifact, but means **every fresh clone must rebuild the C++ engine
  before Layer 2 ratings can be recomputed** (already covered in §7,
  noted here as a "don't forget this step" risk for anyone skimming
  past the run instructions).
- **Card route file extensions**: `src/app/api/card/player/[id]/route.tsx`
  and the team equivalent are `.tsx` (not `.ts`) specifically because
  they contain JSX for `ImageResponse` — Next.js's documented
  requirement for this pattern. Not a bug, just worth knowing if adding
  a new card-like route so the same mistake (originally made once during
  development, per session history) isn't repeated.
- ~~`eslint.config.mjs` didn't ignore `engine/`~~ — **fixed, and this
  was a real, reproducible bug, not just a documentation gap.** The
  config's `build/**` ignore pattern only matches a top-level `build/`
  directory, not `engine/build/**`, so once the C++ engine is built
  locally (a required setup step — see §7), `npm run lint`/`eslint`
  crashed with a parse error on a CMake-generated dependency file that
  happens to have a `.ts` extension
  (`engine/build/CMakeFiles/glicko_engine.dir/compiler_depend.ts`, not
  real TypeScript at all). Added an explicit `"engine/**"` ignore entry.
  Verified: `npm run lint` now runs clean (0 errors; one pre-existing,
  unrelated React Compiler warning in `stats-table.tsx` remains,
  harmless — TanStack Table's `useReactTable()` returns functions that
  can't be memoized, which the compiler flags but doesn't error on).
