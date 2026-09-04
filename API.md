# vct-analytics API

All routes are Next.js App Router route handlers under `src/app/api/`,
running in the Node.js runtime (required — the Postgres driver isn't
Edge-compatible). Bad query params return `400` with a JSON `{"error":
"..."}` message; a missing resource returns `404` the same way. Nothing
ever returns a raw 500 stack trace to the client — see
`src/lib/api-response.ts`.

## The gating shape

Every stat gated by `maps.performanceAvailable` or `maps.economyAvailable`
is shaped as:

```json
{ "value": 223.9, "available": true, "mapsCounted": 193, "mapsTotal": 203 }
```

`value` is `null` whenever `available` is `false` — **never** a
fabricated `0`. `mapsCounted`/`mapsTotal` (present on career-aggregate
endpoints) tell you the real sample size behind an average. Basic stats
that are never gated (kills, deaths, assists) are returned as plain
numbers.

---

## `GET /api/players`

Paginated, alphabetized player index.

| Param | Type | Default | Notes |
|---|---|---|---|
| `page` | int ≥ 1 | 1 | |
| `pageSize` | int 1–200 | 50 | |
| `letter` | `A`–`Z` or `#` | — | `#` matches handles not starting with a letter |

Response: `{ players: [...], pagination: { page, pageSize, total } }`.
Each player row: `{ id, handle, country, maps, rounds, kills, deaths,
kd, rating: {value, available}, lastPlayed }`. `rating` here is the
source's own per-map `ratingAll`, gated and averaged — not MPR/Glicko.

## `GET /api/players/lookup`

Unpaginated `{ id, handle }` list of every player — powers client-side
autocomplete (e.g. the `/network` two-player path finder), where the
paginated `/api/players` endpoint's 200-row cap doesn't work.

## `GET /api/players/:id`

Full profile: header, gated career stat summary, agent pool, recent
matches, complete Glicko-2 rating history. `404` if the id doesn't exist.

```json
{
  "id": 9, "handle": "TenZ", "country": "ca",
  "currentTeam": { "id": 2, "name": "Sentinels", "country": "us" },
  "stats": {
    "maps": 203, "kills": 3452, "deaths": 3061, "assists": 1390, "kd": 1.1277,
    "rating": { "value": 1.0889, "available": true, "mapsCounted": 193, "mapsTotal": 203 },
    "mpr": "... same gated shape ...", "acs": "...", "adr": "...", "kast": "...", "hsPct": "...",
    "fk": "...", "fd": "...", "econ": "...",
    "multikills": { "twoK": {"value": 578, "available": true}, "threeK": "...", "fourK": "...", "fiveK": "..." },
    "clutches": { "v1": "...", "v2": "...", "v3": "...", "v4": "...", "v5": "..." }
  },
  "agentPool": [{ "agent": "jett", "role": "Duelist", "maps": 120, "pickRate": 0.59, "winRate": 0.55 }],
  "recentMatches": [{ "matchId": "...", "event": "...", "date": "...", "opponent": {"id": 2, "name": "..."}, "score": {"us": 2, "them": 1}, "result": "W" }],
  "glicko": {
    "current": { "value": 1721.3, "available": true },
    "currentRd": { "value": 25.167, "available": true },
    "updatedAt": "2026-09-04T09:08:22.745Z",
    "history": [
      { "ratingPeriodEnd": "...", "rating": 1897.92, "ratingDeviation": 71.87,
        "volatility": 0.06, "mapsInPeriod": 10, "usedMprWeighting": false }
    ]
  }
}
```
`currentTeam` comes from the player's most recent `PlayerTeamStint` —
same "most recent stint" approximation as `/api/teams/:id`'s roster (no
explicit active/inactive flag exists in the source).

## `GET /api/teams`

Paginated, alphabetized team index. `page`/`pageSize`/`letter` — same
shape as `/api/players`. Each row: `{ id, name, country, wins, losses,
maps, kills, deaths, kd, rating: {value, available}, lastPlayed }`
(`wins`/`losses` are **series** record, not map record).

## `GET /api/teams/:id`

Returns `{ id, name, country, roster, recentMatches, mapWinRates }`.

**Roster caveat (deliberate, documented, not a bug)**: "current roster" =
every player whose most recent `PlayerTeamStint` (across *any* team) is
with this one. No explicit active/inactive flag exists in the source, so
a retired/inactive player with no later stint still shows as "current."

`recentMatches` (last 10, newest first): `{ matchId, event, date,
opponent, score: {us, them}, result: "W"|"L" }`. `mapWinRates`: per map
name, `{ played, wins, winRate }`.

## `GET /api/stats`

The big sortable/filterable player **or team** stats table — backs
`/stats` and (team mode, region-filtered) `/rankings`.

| Param | Type | Default |
|---|---|---|
| `view` | `totals`\|`per_map`\|`per_series`\|`per_round` | `totals` |
| `statset` | `standard`\|`multi_clutch`\|`advanced` | `standard` |
| `show` | `players`\|`teams` | `players` |
| `side` | `both`\|`atk`\|`def` | `both` |
| `role` | `Duelist`\|`Initiator`\|`Controller`\|`Sentinel` | — |
| `agent` | any key in `AGENT_ROLES` (`src/lib/agent-roles.ts`) | — |
| `active` | boolean | `false` — restricts to players/teams with a map in the last 12 months |
| `minMaps` | int ≥ 0 | 0 |
| `sortBy` | see allowlist below | `glickoRating` |
| `sortDir` | `asc`\|`desc` | `desc` |
| `year` | int | — |
| `region` | `International`\|`Americas`\|`Pacific`\|`EMEA`\|`China` | — |
| `page`, `pageSize` | | 1, 50 |

**`sortBy` allowlist** (validated server-side against an explicit map —
never a raw column name from the client): `maps, rounds, series, kills,
deaths, assists, acs, adr, kast, rating, hsPct, mpr, fk, fd, op, twoK,
threeK, fourK, fiveK, clutch1v1..clutch1v5, econ, glickoRating`.
`glickoRating` is rejected with a `400` when `show=teams` (Glicko is a
player-only rating).

**`view` semantics**: countable stats (kills/deaths/assists/FK/FD/OP/
multikills/clutches) are summed then divided by maps/series/rounds per
`view` — the divisor comes from the *filtered* result set's own
maps/series/rounds, computed via a CTE so sorting by a divided value
(e.g. "Per Series" sorted by kills) reflects the divided ranking, not
the totals ranking. Rate stats (ACS/ADR/KAST/HS%/rating) always stay
map-weighted averages regardless of `view`.

**`side` semantics**: selects `killsAtk`/`killsDef`/`killsAll` etc. —
every `PlayerMapStat` column with a real Attack/Defense split. OP, Econ,
MPR, the multi-kill counts, and the clutch counts have **no** side
breakdown anywhere in the source, so they're gated `unavailable` (never
a side-blind total mislabeled as side-specific) whenever `side !== both`.

**`show=teams` semantics**: team "maps/series/rounds" come from a
distinct `(teamId, matchId, gameId)` grain (a 5-player roster
contributes up to 5 `player_map` rows per map — naively summing would
overcount 5x). Countable stats sum across the roster; rate stats are the
*average of the roster's individual per-map performances* — this
project's own definition (documented in the route), since the reference
site shows only the result, not its formula. Glicko is omitted entirely
for teams (no team-level concept).

**`statset` column sets**: `standard` = maps/rounds/series + K/D/A + FK/
FD/OP/ACS/ADR/KAST/rating/HS% (+ **Glicko** always shown next to the
name, in every statset, for `show=players`). `multi_clutch` = 2K–5K +
clutch1v1–1v5. `advanced` = standard (minus OP) + Econ + **MPR**
(labeled distinctly from the source `rating`).

```
GET /api/stats?statset=advanced&minMaps=50&sortBy=glickoRating&pageSize=1
```
```json
{
  "players": [{
    "id": 1209, "handle": "SWERL", "country": "au",
    "glicko": {"rating": 1730.2, "rd": 24.1, "available": true},
    "maps": 63, "series": 25, "rounds": 1358,
    "kills": {"value": 1096, "available": true}, "deaths": "...", "assists": "...", "kd": 1.0777,
    "fk": "...", "fd": "...", "acs": "...", "adr": "...", "kast": "...", "hsPct": "...",
    "econ": "...", "mpr": {"value": 1.2165, "available": true, "mapsCounted": 10, "mapsTotal": 63}
  }],
  "view": "totals", "statset": "advanced", "show": "players",
  "pagination": {"page": 1, "pageSize": 1, "total": 420}
}
```

## `GET /api/records/kills`

| Param | Type | Default |
|---|---|---|
| `scope` | `map`\|`series` | `map` |
| `sort` | `most`\|`fewest` | `most` |
| `year`, `region` | | — |
| `limit` | int 1–200 | 50 |

`scope=map`: single best/worst `killsAll` per player-map, with player
country flag. `scope=series`: summed across a player's maps within one
`matchId`.

```
GET /api/records/kills?scope=map&limit=1
```
```json
{ "scope": "map", "sort": "most", "records": [
  { "player": {"id": 8480, "handle": "aspas", "country": "br"}, "team": {"id": 2359, "name": "LEVIATÁN"},
    "opponent": "Sentinels", "matchId": "314629", "mapName": "Lotus",
    "event": "Champions Tour 2024: Americas Stage 1", "date": "2024-04-13T23:25:00.000Z",
    "kills": 47, "deaths": 19 }
]}
```
(aspas's real, well-known 47-kill map vs. Sentinels — a useful sanity
check that this endpoint is correct.)

## `GET /api/records/maps`

| Param | Type | Default |
|---|---|---|
| `type` | `longest_map`\|`longest_series`\|`dominance` | `longest_map` |
| `year`, `region`, `limit` | | — |

`longest_map` sorts by round count (`score0+score1`), not the free-text
`duration` string. `longest_series` sums round counts across a match's
maps. `dominance` sorts by round differential descending (clean sweeps).
Every team name in the response is paired with a `team0Country`/
`team1Country` field for flag rendering.

## `GET /api/head-to-head`

Cross-team single-series/map kill-differential "stomps" (one player
out-killing another by 10+), backing `/head-to-head`.

| Param | Type | Default |
|---|---|---|
| `tab` | `differentials`\|`most_stomps`\|`most_stomped` | `differentials` |
| `mode` | `series`\|`map` | `series` |
| `rankBy` | `diff`\|`per_round` | `diff` (only affects `tab=differentials`) |
| `year`, `region`, `limit` | | — |

`tab=differentials`: ranked list of individual stomp matchups, each
`{ matchId, gameId, killer: {id, handle, country}, victim: {id, handle,
country}, kFor, kAgainst, diff, diffPerRound, matchup, event, date }`.
`most_stomps`/`most_stomped`: leaderboard of `{ id, handle, country,
count }` aggregated over the same qualifying stomp list. Response
always includes `totalStomps`.

## `GET /api/nemesis`

Players who over/underperform their normal rating against one specific
opponent team, backing `/nemesis`.

| Param | Type | Default |
|---|---|---|
| `show` | `overperform`\|`underperform` | `overperform` |
| `minMaps` | int ≥ 1 | 10 — applied to *both* the vs-opponent sample and the player's baseline-elsewhere sample |
| `search` | string, max 100 chars | — filters by player handle or opponent team name |
| `limit` | int 1–200 | 50 |

Each record: `{ player: {id, handle, country}, opponent: {id, name,
country}, maps, baselineMaps, ratingVs, normalRating, deltaRating,
acsVs, normalAcs, deltaAcs }`. Response includes `totalMatchups`.

## `GET /api/network`

Precomputed teammate-connectivity leaderboard (`network_stats`), backing
`/network`'s "Closest to Everyone" table.

| Param | Type | Default |
|---|---|---|
| `era` | `all`\|`2023+` | `all` |
| `limit` | int 1–200 | 25 |

Each row: `{ id, handle, country, avgHops, maxHops, weightedAvgHops,
seriesCount, teammateCount, teams: [{id, name, country}] }`. `teams` is
the player's own career team history (via `PlayerTeamStint`), not their
teammates' orgs. Response includes `componentSize`.

## `GET /api/network/path`

Live BFS shortest path between two specific players (not precomputed —
cheap enough per-request at this graph size, ~1,200 nodes).

| Param | Type | Required |
|---|---|---|
| `from`, `to` | int (player id) | yes |
| `era` | `all`\|`2023+`, default `all` | no |

Returns `{ connected: boolean, hops?, path: [{id, handle, country}] }`.

## `GET /api/events`

Unpaginated index of every tier-1 event. Returns `{ events: [{ id, name,
slug, region, startDate, endDate, matches, teams }] }`. `region` is
`"International"` whenever the event spans multiple regions or the
source's own `region` is null.

## `GET /api/events/:id`

Full event detail: `{ id, name, slug, region, startDate, endDate,
stages, participatingTeams }`. Each stage: `{ name, isBracket, matches,
columns, edges }` — `columns`/`edges` are only populated when
`isBracket` is true (bracket edges are inferred from team progression —
a team's chronologically next match within the stage — not from any
explicit "advances to" field, which doesn't exist in the source).
Non-bracket stages (Swiss, group play) and malformed bracket shapes
return `isBracket: false` with `columns`/`edges` null; the frontend
renders those as a plain grouped match list instead.

## `GET /api/home`

Backs the home page's 16 top-10 "All-Time Legacy Tracker" leaderboard
cards. One query computes every eligible player's/team's full set of raw
career totals; this route slices the top 10 per category in JS rather
than issuing 16 separate queries.

| Param | Type | Default |
|---|---|---|
| `show` | `players`\|`teams` | `players` |
| `era` | `all`\|`21-22`\|`23plus` | `all` |
| `active` | boolean | `false` |

Response: `{ show, era, volume: { kills, firstKills, assists, plusMinus,
aces, clutchScore, mapsPlayed, roundsPlayed }, efficiency: { rating,
trueAdr, acs, kpr, kd, kast, fkRate, hsPct } }` — each an array of up to
10 `{ id, name, country, value }`, sorted descending. A `maps >= 10`
floor keeps single-map flukes off the rate-based lists; it's an internal
floor, not a user-facing filter param.

## `GET /api/card/player/:id`, `GET /api/card/team/:id`

Not JSON — returns a PNG (`next/og`'s `ImageResponse`, Satori-rendered)
sized 900×1000. Player card: header (flag, handle, role, maps, K/D),
5 core stats (ACS/ADR/KAST/HS%/Clutch%), and a 5-axis radar chart (Entry/
Trading/Clutch/Utility/Consistency) scored as **true percentile rank**
(Postgres `PERCENT_RANK()`) against the population of every other
eligible player's own career averages for that axis — not a z-score.
Team card: same layout, radar axes Attack/Defense/Pistols/Firepower/
Consistency, percentile against other teams. `404` (plain text, not
JSON — these routes don't go through `handleApiRoute`) if the id doesn't
exist.
