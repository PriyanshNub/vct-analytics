# vct-analytics API

All routes are Next.js App Router route handlers under `src/app/api/`,
running in the Node.js runtime (required — the Postgres driver isn't
Edge-compatible). Bad query params return `400` with a JSON `{"error":
"..."}` message; a missing resource returns `404` the same way. Nothing
ever returns a raw 500 stack trace to the client — see
`src/lib/api-response.ts`.

## The gating shape

Every stat gated by `maps.performanceAvailable` or `maps.economyAvailable`
(per `PLANNING.md` §4) is shaped as:

```json
{ "value": 223.9, "available": true, "mapsCounted": 193, "mapsTotal": 203 }
```

`value` is `null` whenever `available` is `false` — **never** a fabricated
`0`. `mapsCounted`/`mapsTotal` (present on career-aggregate endpoints) tell
you the real sample size behind an average, so a client can render "based
on 193 of 203 maps" instead of implying full coverage. Basic stats that are
never gated (kills, deaths, assists — verified 100% populated regardless
of the flags) are returned as plain numbers.

---

## `GET /api/players`

Paginated, alphabetized player index.

| Param | Type | Default | Notes |
|---|---|---|---|
| `page` | int ≥ 1 | 1 | |
| `pageSize` | int 1–200 | 50 | |
| `letter` | `A`–`Z` or `#` | — | `#` matches handles not starting with a letter |

```
GET /api/players?pageSize=3
```
```json
{
  "players": [
    { "id": 1953, "handle": "10X", "country": "kr", "maps": 41, "rounds": 862,
      "kills": 575, "deaths": 642, "kd": 0.8956,
      "rating": { "value": 0.88, "available": true },
      "lastPlayed": "2022-03-26T07:00:00.000Z" }
  ],
  "pagination": { "page": 1, "pageSize": 3, "total": 1226 }
}
```
`rating` here is the source's own per-map `ratingAll` averaged (gated) —
matching the reference site's index convention. The custom MPR/Glicko
ratings are on `/api/players/:id` and `/api/stats` (`statset=advanced`),
labeled explicitly there so they're never confused with the source rating.

## `GET /api/players/:id`

Full profile: header, gated career stat summary, and the complete Glicko-2
rating history. `404` if the id doesn't exist.

```
GET /api/players/9
```
```json
{
  "id": 9, "handle": "TenZ", "country": "ca",
  "currentTeam": { "id": 2, "name": "Sentinels", "country": "us" },
  "stats": {
    "maps": 203, "kills": 3452, "deaths": 3061, "assists": 1390, "kd": 1.1277,
    "rating": { "value": 1.0889, "available": true, "mapsCounted": 193, "mapsTotal": 203 },
    "mpr": { "value": 1.0663, "available": true, "mapsCounted": 193, "mapsTotal": 203 },
    "acs": { "...": "same gated shape" }, "adr": "...", "kast": "...", "hsPct": "...",
    "fk": "...", "fd": "...", "econ": "...",
    "multikills": { "twoK": {"value": 578, "available": true}, "threeK": "...", "fourK": "...", "fiveK": "..." },
    "clutches": { "v1": "...", "v2": "...", "v3": "...", "v4": "...", "v5": "..." }
  },
  "glicko": {
    "current": { "value": 1721.3, "available": true },
    "currentRd": { "value": 25.167, "available": true },
    "updatedAt": "2026-09-04T09:08:22.745Z",
    "history": [
      { "ratingPeriodEnd": "2021-03-21T...", "rating": 1897.92, "ratingDeviation": 71.87,
        "volatility": 0.06, "mapsInPeriod": 10, "usedMprWeighting": false },
      "... one row per event the player was rated in, chronological ..."
    ]
  }
}
```
`currentTeam` comes from the player's most recent `PlayerTeamStint` — see
the roster caveat on `/api/teams/:id` below, same underlying approximation.

## `GET /api/teams`

Paginated, alphabetized team index. `page`/`pageSize`/`letter` — same as
`/api/players`. Returns name, country, **series** W-L record (not map
record), maps played, K/D, gated average rating, last played.

## `GET /api/teams/:id`

```
GET /api/teams/2   ->  Sentinels
```
Returns `{ id, name, country, roster, recentMatches, mapWinRates }`.

**Roster caveat (documented here deliberately, not fixed — per
`PLANNING.md` §5)**: "current roster" = every player whose most recent
`PlayerTeamStint` (across *any* team) is with this one. There's no explicit
active/inactive flag in the source, so a player who retired or went
inactive with no later stint still shows as "current" indefinitely — this
is a known, accepted approximation, not a bug. (A real duplication bug in
the underlying stint derivation — the same player appearing 2-3× for one
team from a tie-breaking issue in the ETL's gaps-and-islands SQL — **was**
found and fixed while building this route; see `etl/load.ts`'s comment on
the `player_team_stints` INSERT and the `git log` for the fix.)

`recentMatches` (last 10, newest first): `{ matchId, event, date, opponent,
score: {us, them}, result: "W"|"L" }`. `mapWinRates`: per map name, `{
played, wins, winRate }`.

## `GET /api/stats`

The big sortable/filterable player stats table.

| Param | Type | Default |
|---|---|---|
| `view` | `totals`\|`per_map`\|`per_series`\|`per_round` | `totals` |
| `statset` | `standard`\|`multi_clutch`\|`advanced` | `standard` |
| `minMaps` | int ≥ 0 | 0 |
| `sortBy` | see allowlist below | `maps` |
| `sortDir` | `asc`\|`desc` | `desc` |
| `year` | int | — |
| `region` | `Americas`\|`Pacific`\|`EMEA`\|`China` | — |
| `page`, `pageSize` | | 1, 50 |

**`sortBy` allowlist** (validated server-side — anything else is a `400`,
never a raw-column SQL injection risk): `maps, rounds, series, kills,
deaths, assists, acs, adr, kast, rating, hsPct, mpr, fk, fd, twoK, threeK,
fourK, fiveK, clutch1v1..clutch1v5, econ, glickoRating`.

**`view` semantics** (an interpretation — the brief doesn't define this
precisely): countable stats (kills/deaths/assists/FK/FD/multikills/
clutches) are summed then divided by maps/series/rounds played per `view`.
Rate stats (ACS/ADR/KAST/HS%/rating) always stay map-weighted averages
regardless of `view` — "ACS per round" isn't a distinct meaningful stat the
way "kills per round" is, so it doesn't change.

**`statset` column sets**: `standard` = maps/rounds/series + K/D/A + ACS/
ADR/KAST/rating/HS%. `multi_clutch` = 2K–5K + clutch1v1–1v5 (career sums,
gated). `advanced` = standard + FK/FD + econ (gated) + **`mpr`** (gated,
labeled distinctly) + **`glicko`** (`{rating, rd, available}`, from the
player's current cached Glicko-2 state — career-level, not affected by
`view`). `mpr` and `glicko` are always separate, clearly labeled fields —
never conflated with the source `rating`.

```
GET /api/stats?statset=advanced&minMaps=50&sortBy=rating&pageSize=1
```
```json
{
  "players": [{
    "id": 1209, "handle": "SWERL", "country": "au", "maps": 63, "series": 25, "rounds": 1358,
    "kills": {"value": 1096, "available": true}, "deaths": "...", "assists": "...", "kd": 1.0777,
    "acs": {"value": 268.8, "available": true, "mapsCounted": 10, "mapsTotal": 63}, "adr": "...", "kast": "...", "hsPct": "...",
    "fk": "...", "fd": "...", "econ": "...",
    "mpr": {"value": 1.2165, "available": true, "mapsCounted": 10, "mapsTotal": 63},
    "glicko": {"rating": 1432.94, "rd": 32.5386, "available": true}
  }],
  "view": "totals", "statset": "advanced", "pagination": {"page": 1, "pageSize": 1}
}
```

## `GET /api/records/kills`

| Param | Type | Default |
|---|---|---|
| `scope` | `map`\|`series` | `map` |
| `sort` | `most`\|`fewest` | `most` |
| `year`, `region` | | — |
| `limit` | int 1–200 | 50 |

`scope=map`: single best/worst `killsAll` per player-map.
`scope=series`: summed across a player's maps within one `matchId`.

```
GET /api/records/kills?scope=map&limit=1
```
```json
{ "scope": "map", "sort": "most", "records": [
  { "player": {"id": 8480, "handle": "aspas"}, "team": {"id": 2359, "name": "LEVIATÁN"},
    "opponent": "Sentinels", "matchId": "314629", "mapName": "Lotus",
    "event": "Champions Tour 2024: Americas Stage 1", "date": "2024-04-13T23:25:00.000Z",
    "kills": 47 }
]}
```
(That's a real, well-known record — aspas's 47-kill map vs. Sentinels,
2024 Americas Stage 1 — a useful sanity check that this endpoint is
correct.) Every record row carries `matchId` for the Phase-3 match-detail
link-out.

## `GET /api/records/maps`

| Param | Type | Default |
|---|---|---|
| `type` | `longest_map`\|`longest_series`\|`dominance` | `longest_map` |
| `year`, `region`, `limit` | | — |

`longest_map` sorts by **round count** (`score0+score1`), not the free-text
`maps.duration` string (`"MM:SS"`) — round count captures "longest"
faithfully without a text-parsing risk; `duration` is still returned for
display. `longest_series` sums round counts across a match's maps.
`dominance` sorts by round differential (`|score0-score1|`) descending —
finds clean sweeps (13-0s).
