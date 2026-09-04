# engine — Glicko-2 rating engine (Layer 2)

A standalone C++ batch job that computes career Glicko-2 skill ratings from
Postgres, using Layer 1's Match Performance Rating (`player_map.mprAll`) to
weight each map's outcome instead of plain win/loss, and writes the result
back into `glicko_rating_history` + the `players.currentGlicko*` cache.

## Build & run

One-time setup:

```
brew install cmake libpqxx
```

Build:

```
cmake -B engine/build -S engine
cmake --build engine/build
```

Run (uses the same `DATABASE_URL` as the rest of the app — Prisma's
`?schema=public` query parameter is stripped automatically, since plain
libpq doesn't understand it):

```
export DATABASE_URL="postgresql://vct:vct_dev_password@localhost:5432/vct_analytics?schema=public"
./engine/build/glicko_engine
```

Postgres must already be migrated and loaded (`docker-compose up -d`,
`npx prisma migrate deploy`, `npm run etl`, `npm run mpr`) before running
this — the engine reads `player_map`/`maps`/`matches` and needs `mprAll` to
already be populated for its weighting to have any effect.

**Idempotent**: every run truncates `glicko_rating_history` and clears
`players.currentGlicko*` before recomputing from scratch, so it's safe to
re-run after an ETL/MPR refresh — same posture as `etl/load.ts` and
`etl/compute-mpr.ts`.

## Algorithm

Standard Glickman Glicko-2 (`τ = 0.5`, convergence `ε = 0.000001` — the
constants from the original paper's worked example), implemented in
`src/Glicko2.hpp`/`.cpp` independent of any database code. New players seed
at the conventional (1500, 350, 0.06). A player who never has a qualifying
game is left `NULL` in `currentGlicko*` rather than seeded with a default —
"no rating yet" is honest, a fabricated 1500 for someone with zero data
isn't.

### Rating periods = events

One rating period is one `matches.eventId`, ordered chronologically by that
event's earliest match. `glicko_rating_history.ratingPeriodEnd` is the
event's *latest* match timestamp.

### Team games -> pairwise Glicko games

Glicko-2 is a 1v1 rating system. Each player's map is expanded into 5
pairwise "games" — one against each of the 5 players on the opposing
`teamIdx` for that map — all 5 sharing the same score (see below). There's
no per-duel weighting from `kill_matrix` in this pass; that's a plausible
future refinement, not implemented here.

### Outcome scoring — the actual "weight by MPR" part

```
result = 1 if the player's team won the map, 0 if they lost
         (maps with a null or tied score are excluded up front)

if mprAll is available for that player-map:
    score = clamp(0, 1, 0.7 * result + 0.3 * (0.5 + (mprAll - 1.0)))
else:
    score = result   // no MPR to weight with — plain win/loss
```

`mprAll` is already rescaled onto a ~1.0-centered scale in Layer 1, so
`(mprAll - 1.0)` is directly usable as a signed above/below-average
adjustment. The 70/30 blend keeps the actual competitive result dominant (a
loss is still mostly a loss) while letting individual performance shift the
score within a band — e.g. a strong stat line on the losing side scores
above 0 but still below 0.5 in the typical case. This is a documented,
tunable design choice, not a claim of literature-standard precision — same
spirit as the Layer 1 formula.

`glicko_rating_history.usedMprWeighting` is `true` only if *every* game a
player had in that period used real MPR data; `false` if any game that
period fell back to plain win/loss — lets the rating chart flag "based on
partial data" segments.

### Handling inactive periods

The engine walks **every period in chronological order for every player
ever rated**, not just the periods each player has games in. A player with
zero games in a period still gets Glicko-2's standard "no games" step
applied (`φ* = sqrt(φ² + σ²)`, growing RD to reflect rising uncertainty) —
silently, so their state is correct whenever they next appear. A
`glicko_rating_history` row is only **persisted** for periods a player
actually played, to avoid a sparse ~1,226-players × 112-periods table of
no-op rows.

This period-by-period, all-players-in-lockstep design also solves a
correctness subtlety: every opponent-rating lookup within a period must use
the opponent's rating **as of the start of that period** (a snapshot taken
once per period, before any of that period's updates are applied) — never
an opponent's rating already updated earlier in the same period's
processing.

## Files

- `src/Glicko2.hpp` / `.cpp` — the algorithm itself, no database
  dependency, unit-testable in isolation.
- `src/Database.hpp` / `.cpp` — all SQL (libpqxx), kept separate from the
  math.
- `src/main.cpp` — orchestrates the period-by-period run, prints the
  summary and a rating-history sample.

## Verified run (against the loaded dataset)

```
112 periods, 1,226 players ever rated, 5,982 player-period rows written,
364,160 games processed. Runs in ~2 seconds.
```

TenZ's rating history (`glicko_rating_history` joined to `players`) tracks
his known career shape: rating rises fast early (few games, high
uncertainty), RD shrinks under consistent play, widens across a real gap in
his `player_team_stints` history, and his last rated period (2024-08-25)
matches his known Sentinels departure date found independently during data
inspection.
