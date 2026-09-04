# vct-analytics — Planning

Based on direct inspection of `vct-e6a3b39d.duckdb` (see prior session notes). The
source `.duckdb` file is **read-only** to this project — nothing here ever writes
back into it. All ETL is one-directional: DuckDB → Postgres.

---

## 1. Proposed Prisma / PostgreSQL schema

Mapping stays close to the source tables — same grain, same columns, renamed to
camelCase and typed properly. No restructuring except where explicitly noted
(roster stints, rating history, MPR columns — all *additive*, not source changes).

Design decisions carried over from data inspection:
- `match_id` / `game_id` stay **String** (they're source varchars; casting to int
  is unnecessary risk for zero benefit).
- `player_id` / `team_id` stay **Int** (source ints, already clean FKs, zero orphans).
- `China` rows and the `performance_available` / `economy_available` flags are
  **not altered, backfilled, or "fixed"** — ETL copies them as-is. Whatever the
  source says is available is what's available.
- `notables.opponents` (nested STRUCT list) → `Json` (Postgres `jsonb`). It's
  read-only display data (who was in a clutch/multikill), not something we
  query relationally.
- `PlayerMapStat.teamId` is a **denormalized, ETL-derived** column (resolved
  from `teamIdx` through `Match.team0Id/team1Id` at ingest time) so
  team-filtered queries on `/stats`, `/players`, `/records` don't need a join
  through `Map → Match` on every request. It exists only in our Postgres
  schema — the source `.duckdb` file has no such column and is never touched;
  re-running the ETL against a freshly redownloaded snapshot just recomputes
  it the same way, so there's nothing to keep in sync by hand.

```prisma
// schema.prisma (models only — generator/datasource omitted)

model Player {
  id          Int      @id                 // source player_id
  handle      String                        // source player_name
  country     String?
  sourceUrl   String?                       // source player_url

  mapStats       PlayerMapStat[]
  killsAsRow     KillMatrixEntry[]     @relation("rowPlayer")
  killsAsCol     KillMatrixEntry[]     @relation("colPlayer")
  notables       NotableEvent[]
  glickoHistory  GlickoRatingHistory[]
  teamStints     PlayerTeamStint[]

  // Cached "current" snapshot for cheap leaderboard reads — kept in sync by
  // the C++ engine's batch write, not derived on read.
  currentGlickoRating     Float?
  currentGlickoRD         Float?
  currentGlickoVolatility Float?
  glickoUpdatedAt         DateTime?

  @@index([handle])
}

model Team {
  id          Int      @id                 // source team_id
  name        String
  country     String?
  sourceUrl   String?

  homeMatches Match[]  @relation("team0")
  awayMatches Match[]  @relation("team1")
  stints      PlayerTeamStint[]
  mapStats    PlayerMapStat[]

  @@index([name])
}

model Match {
  id                  String    @id        // source match_id (string)
  sourceUrl           String?
  event               String?
  eventId             Int?
  eventSlug           String?
  seriesText          String?
  seriesStage         String?
  seriesRound          String?
  dateText            String?
  tsEt                String?
  utcTimestamp        DateTime?
  patch               String?
  team0Id             Int?
  team1Id             Int?
  score0              Int?
  score1              Int?
  status              String?
  listingStatus       String?               // e.g. "Completed" | "Upcoming"
  format              String?
  veto                String[]
  fetchedOverview     Boolean?
  fetchedPerformance  Boolean?
  fetchedEconomy      Boolean?
  isInternational     Boolean?
  region              String?               // null for international events
  isShowmatch         Boolean?

  team0  Team?  @relation("team0", fields: [team0Id], references: [id])
  team1  Team?  @relation("team1", fields: [team1Id], references: [id])
  maps   Map[]

  @@index([eventId])
  @@index([utcTimestamp])
  @@index([region])
}

model Map {
  matchId               String
  gameId                String
  mapName               String?
  pickedByTeam          Int?                // 0/1 side index, or null (decider)
  duration              String?
  score0                Int?
  score1                Int?
  performanceAvailable  Boolean
  economyAvailable      Boolean

  match        Match             @relation(fields: [matchId], references: [id])
  rounds       Round[]
  playerStats  PlayerMapStat[]
  killMatrix   KillMatrixEntry[]
  notables     NotableEvent[]

  @@id([matchId, gameId])
  @@index([performanceAvailable])
  @@index([economyAvailable])
}

model Round {
  matchId     String
  gameId      String
  roundNum    Int
  winnerTeam  Int?
  side        String?             // "attack" | "defense" — always present in source
  outcome     String?
  loadoutT0   Int?                // null when economyAvailable = false
  loadoutT1   Int?
  bankT0      Int?
  bankT1      Int?

  map  Map  @relation(fields: [matchId, gameId], references: [matchId, gameId])

  @@id([matchId, gameId, roundNum])
}

model PlayerMapStat {
  playerId  Int
  matchId   String
  gameId    String
  teamIdx   Int                   // 0/1 as in source — kept for traceability
  teamId    Int?                  // resolved during ETL: teamIdx=0 -> Match.team0Id,
                                   // teamIdx=1 -> Match.team1Id. Denormalized so
                                   // team-filtered queries (/stats, /players, /records)
                                   // don't need a join through Map -> Match every time.
  agents    String[]

  ratingAll Float?  ratingAtk Float?  ratingDef Float?
  acsAll    Int?    acsAtk    Int?    acsDef    Int?
  adrAll    Int?    adrAtk    Int?    adrDef    Int?
  killsAll  Int?    killsAtk  Int?    killsDef  Int?
  deathsAll Int?    deathsAtk Int?    deathsDef Int?
  assistsAll Int?   assistsAtk Int?  assistsDef Int?
  fkAll     Int?    fkAtk     Int?    fkDef     Int?
  fdAll     Int?    fdAtk     Int?    fdDef     Int?
  kastAll   Int?    kastAtk   Int?    kastDef   Int?
  hsPctAll  Int?    hsPctAtk  Int?    hsPctDef  Int?

  twoK  Int?  threeK Int?  fourK Int?  fiveK Int?
  clutch1v1 Int?  clutch1v2 Int?  clutch1v3 Int?  clutch1v4 Int?  clutch1v5 Int?

  econ     Int?                   // null when economyAvailable = false
  plants   Int?
  defuses  Int?

  // --- Layer 1: computed, not from source (see §2) ---
  mprAll   Float?
  mprAtk   Float?
  mprDef   Float?
  mprComputedAt DateTime?

  player  Player @relation(fields: [playerId], references: [id])
  map     Map    @relation(fields: [matchId, gameId], references: [matchId, gameId])
  team    Team?  @relation(fields: [teamId], references: [id])

  @@id([playerId, matchId, gameId])
  @@index([matchId, gameId, teamIdx])
  @@index([teamId])
  @@index([playerId, teamId])
}

model KillMatrixEntry {
  matchId       String
  gameId        String
  rowPlayerId   Int
  colPlayerId   Int
  kills         Int?
  deaths        Int?
  opKills       Int?
  opDeaths      Int?
  fkKills       Int?
  fkDeaths      Int?

  map        Map     @relation(fields: [matchId, gameId], references: [matchId, gameId])
  rowPlayer  Player  @relation("rowPlayer", fields: [rowPlayerId], references: [id])
  colPlayer  Player  @relation("colPlayer", fields: [colPlayerId], references: [id])

  @@id([matchId, gameId, rowPlayerId, colPlayerId])
}

model NotableEvent {
  id             Int      @id @default(autoincrement()) // source has no natural PK
  playerId       Int
  matchId        String
  gameId         String
  playerTeamIdx  Int?
  statType       String              // two_k | three_k | ... | clutch_1v5
  roundNum       Int?
  opponents      Json                // [{name, agent}] — display-only

  player  Player  @relation(fields: [playerId], references: [id])
  map     Map     @relation(fields: [matchId, gameId], references: [matchId, gameId])

  @@index([playerId, statType])
  @@index([matchId, gameId])
}

// --- Derived tables (built by ETL/batch jobs, not 1:1 with any source table) ---

model PlayerTeamStint {
  id          Int       @id @default(autoincrement())
  playerId    Int
  teamId      Int
  startDate   DateTime
  endDate     DateTime
  mapsPlayed  Int

  player  Player  @relation(fields: [playerId], references: [id])
  team    Team    @relation(fields: [teamId], references: [id])

  @@index([playerId])
  @@index([teamId])
}

model GlickoRatingHistory {
  id                Int       @id @default(autoincrement())
  playerId          Int
  ratingPeriodEnd   DateTime           // see §2 for period definition
  rating            Float
  ratingDeviation   Float
  volatility        Float
  mapsInPeriod      Int
  usedMprWeighting  Boolean            // false = fell back to win/loss (see §4)

  player  Player  @relation(fields: [playerId], references: [id])

  @@index([playerId, ratingPeriodEnd])
}
```

---

## 2. Where MPR and Glicko history live

- **Layer 1 (Match Performance Rating)**: lives as `mprAll` / `mprAtk` / `mprDef`
  columns **directly on `PlayerMapStat`**, not a separate table. It's a 1:1
  derived value per player-per-map — the same grain as the row it's computed
  from, so a join table would just be overhead. `mprComputedAt` marks when the
  batch job last (re)computed it, and stays `null` for maps where
  `performanceAvailable = false` (MPR is mathematically undefined there — see
  §4 for how Layer 2 handles that gap).

- **Layer 2 (Glicko-2 career rating)**: a genuine time series → separate table,
  `GlickoRatingHistory`, one row per player per **rating period**. A rating
  period = one event (`eventId`) — Glicko-2's math assumes results within a
  period are simultaneous, and treating every map as its own period would
  understate rating volatility and produce a noisy, technically-incorrect
  chart. One row per player per event they played in a given event is also
  the natural x-axis granularity for the profile page's rating chart.

  `Player.currentGlickoRating/RD/volatility` is a denormalized cache of the
  latest `GlickoRatingHistory` row per player, written by the same C++ batch
  job — so leaderboards/records pages don't need a `DISTINCT ON` or window
  query per request.

---

## 3. Ingestion: ETL to Postgres (not querying DuckDB live)

**Decision: migrate via ETL, DuckDB is dev-time source data only, never queried
at runtime by the app.**

Reasoning:
1. **Prisma requires Postgres.** That alone settles it — Prisma has no DuckDB
   provider, and swapping the ORM isn't on the table.
2. **We need writable columns Postgres, not DuckDB, will hold** — `mprAll`,
   `GlickoRatingHistory`, `PlayerTeamStint`, the cached `currentGlicko*`
   fields. DuckDB here is a static analytical snapshot; it's the wrong tool
   for a table that a C++ batch job updates repeatedly.
3. **The C++ engine needs a stable write target.** Postgres via libpq is a
   well-trodden, well-documented path; writing back into someone else's
   `.duckdb` snapshot is both unnecessary and exactly the kind of dataset
   mutation we've agreed never to do.
4. **Query shape mismatch.** The site's actual query patterns (paginated
   leaderboards, filtered career totals, single-player profile fetch) are
   OLTP-shaped, small, indexed point/range lookups — Postgres's strength.
   DuckDB is optimized for full-table analytical scans, which isn't what a
   Next.js API route does per request.
5. **Decouples data refresh from app uptime.** ETL runs once (or re-runs when
   a newer `.duckdb` snapshot is downloaded); the running app never depends on
   the source file's availability or schema stability.

ETL shape: a one-off script (Node/TS using a DuckDB read client, or Python) that
reads each of the 8 source tables and bulk-inserts into the matching Postgres
tables 1:1, then a second pass derives `PlayerTeamStint` from the ingested
`Match`/`PlayerMapStat` data. This is strictly additive/derivative — the
`.duckdb` file itself is opened read-only and never modified.

---

## 4. Respecting `performance_available` / `economy_available` everywhere

**Principle: never let a `null` or missing row silently become a `0`.** A gated
stat is either shown with its real value, or shown as an explicit
"unavailable," never coerced to zero, empty-string-as-zero, or dropped from an
average without saying so.

Concrete mechanism:

1. **Two named stat categories, defined once, reused everywhere:**
   - `PERFORMANCE_STATS` — rating, ACS, ADR, KAST, HS%, K/D/A splits, FK/FD,
     multikills, clutches, kill_matrix rows → gated by `performanceAvailable`.
   - `ECONOMY_STATS` — `econ`, `loadoutT0/T1`, `bankT0/T1`, and anything
     derived from them (eco-round win%, buy-round conversion) → gated by
     `economyAvailable`.
   - `side`/`outcome`/`winnerTeam` on `Round` are **not** gated — confirmed
     100% populated in the source regardless of the flags.

2. **API response shape carries availability alongside value**, never bakes it
   into the number:
   ```json
   { "acsAvg": null, "acsAvailable": false, "mapsCounted": 0, "mapsTotal": 42 }
   ```
   A `StatCell`-style UI component always takes `{ value, available }` and
   renders `—` whenever `available` is false or `value` is null — it never
   receives a bare number for a gated stat.

3. **Aggregation queries filter the denominator, not just the numerator**: any
   `AVG()`/`SUM()` over a gated column is computed only over rows where the
   relevant flag is true, and the response includes `mapsCounted` vs.
   `mapsTotal` so a career page can say "ACS based on 34 of 42 maps" rather
   than imply full coverage. `AVG()` skips SQL `NULL`s naturally, but we still
   filter explicitly on the flag rather than relying on that, since (per data
   inspection) a small number of rows have `performanceAvailable = true` yet
   still hold nulls in some columns — belt and suspenders.

4. **Leaderboards/records pages** built on a gated category filter to
   `available = true` rows outright (you can't rank on a stat that doesn't
   exist for the row) and carry a footnote computed live from actual coverage
   (e.g., "based on N of M maps with performance data") rather than a
   hardcoded percentage.

5. **Downloadable player/team cards (Phase 3)** follow the same `—`-not-`0`
   rule, plus a one-line coverage caveat printed on the card itself, since a
   downloaded card has no surrounding page context to explain gaps.

6. **Layer 1 → Layer 2 fallback**: MPR is undefined on maps with
   `performanceAvailable = false` (its inputs don't exist). Rather than
   silently excluding those maps' outcomes from career rating entirely, the
   Glicko-2 engine falls back to **plain win/loss (score margin) weighting**
   for that rating period when MPR coverage is incomplete, and marks the
   resulting `GlickoRatingHistory` row's `usedMprWeighting = false` so the UI
   can show a "based on partial data" indicator on that segment of the rating
   chart instead of pretending every result was MPR-weighted.

---

## 5. Gaps between the data and planned features — assumptions to confirm

- **Team "current roster" (team profile page, Phase 2)**: `PlayerTeamStint`
  gives clean start/end tenure per player, but there's no explicit
  active/inactive flag. Assumption: a player counts as "current roster" if
  their latest stint's team matches this team **and** that stint's last map
  falls within a recency window (e.g. the team's most recent event) — without
  this, a retired/benched player with no later stint would show as
  permanently rostered. Spot-checked one player's transfer history (clean,
  non-overlapping); **not exhaustively verified across all 1,226 players** —
  possible edge cases (same-event stand-ins on two rosters, simultaneous
  overlapping stints) haven't been ruled out and should be checked during
  Phase 2 ETL, not assumed away now.

- **Player-vs-player head-to-head (Phase 3)**: `kill_matrix` covers ~82% of
  maps, gated by `performanceAvailable` — same rule as §4 applies. Also
  unverified: whether `kill_matrix` rows ever include teammate pairs (not just
  opposing-team pairs) — needs a quick check before building the compare
  feature so we don't misrepresent a teammate as an "opponent."

- **Events bracket/flowchart view (Phase 4) — the biggest real gap.** The
  dataset has `event`/`eventId`/`eventSlug`/`seriesStage`/`seriesRound`/
  `seriesText` but **no explicit bracket-position or "advances to" field**.
  Different events use different formats (Swiss, single-elim, double-elim,
  group stage), and `seriesStage`/`seriesRound` are free-text labels (e.g.
  "Playoffs: Upper Final") that would need per-event-format parsing to
  reconstruct a bracket. Two options, to decide when Phase 4 actually starts:
  (a) best-effort auto-layout grouped by stage/round label, accepting it won't
  always draw correct advancement lines for every format, or (b) a small
  manual bracket-structure config per major event, hand-authored, guaranteed
  correct but not scalable to every event in the dataset. Flagging now,
  deciding later — it doesn't block Phases 1–3.

- **`patch` field** is free text ("Patch 4.09"), not normalized/sortable as-is
  — fine for display, would need parsing if we ever want a "filter by patch"
  control. Minor, not blocking.

- **Rating-period boundary for Glicko-2** (per-event, per §2) is our own
  design choice, not something the data specifies — flagging it here as a
  decision made, not a gap, in case you want a different granularity (e.g.
  per-week) before Phase 1 build starts.

---

## 6. Phased build order — confirmed, one clarification

The brief's phase order holds. One adjustment: **the flag-gating contract in
§4 (stat categories, API shape, `StatCell` convention) needs to be settled as
part of Phase 1**, not bolted on later — it's exactly the kind of thing that's
cheap to do right from the first API route and expensive to retrofit once
`/stats` and the player profile page exist. Phase 1 as scoped ("schema, data
loading, Match Performance Rating, Glicko-2 engine, REST API, player profile
page, /stats page") already covers this implicitly; just calling it out
explicitly so it's not treated as a Phase 2 polish item.

- **Phase 1 (MVP)**: schema + ETL (§1, §3) → flag-gating contract (§4) →
  Layer 1 MPR (§2) → Layer 2 Glicko-2 (§2, C++, libpq) → REST API → player
  profile page + rating chart → `/stats`.
- **Phase 2**: `/players`, `/teams`, `/records` (kills + maps), team profile
  page — this is where `PlayerTeamStint` roster derivation gets exercised and
  the "current roster" assumption (§5) gets tested against real data.
- **Phase 3**: head-to-head compare, downloadable player/team cards — exercise
  the kill_matrix coverage gap and the teammate/opponent assumption (§5).
- **Phase 4**: events bracket/flowchart view — scope the parsing-vs-manual-config
  decision (§5) once we're actually here, against real event data.

No changes to ordering; nothing above requires reshuffling phases, only the
Phase 1 clarification and the flagged assumptions to revisit at their
respective phases.
