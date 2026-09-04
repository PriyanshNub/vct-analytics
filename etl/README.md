# etl

Loads the VCT dataset from a local `.duckdb` snapshot (downloaded from
vct-reference.com, path configurable via `DUCKDB_PATH`, default
`../vct-e6a3b39d.duckdb`) into the Postgres database defined by
`DATABASE_URL`, following the mapping documented in `PLANNING.md`.

**The `.duckdb` file is opened read-only and never modified.** You can
redownload a fresh snapshot at any time, swap it into place under the same
filename (or point `DUCKDB_PATH` at the new one), and re-run this script —
it fully replaces the mirrored tables' contents each run, so there's nothing
to reconcile by hand.

## Run

```
docker-compose up -d        # Postgres must be running
npx prisma migrate deploy   # schema must be up to date
npm run etl                 # or: npx tsx etl/load.ts
```

## What it does

1. Opens the `.duckdb` file read-only and reads all 8 source tables.
2. **Players & Teams**: upserted by natural id (`ON CONFLICT ... DO UPDATE`)
   rather than truncated — they're the tables `GlickoRatingHistory` (built
   in a later prompt) has a foreign key into, so they're never wiped by this
   script even after rating data exists.
3. **Matches, Maps, Rounds, PlayerMapStat, KillMatrixEntry, NotableEvent**:
   fully truncated and reloaded in one transaction, in FK-safe order.
   Nothing outside this ETL's own mirrored tables references these via
   foreign key, so a clean truncate-and-reload is safe and simplest.
4. Resolves `PlayerMapStat.teamId` from `teamIdx` + the parent match's
   `team0Id`/`team1Id`.
5. Recomputes `PlayerTeamStint` (derived roster-over-time table) from the
   freshly loaded data.
6. Prints a per-table load summary and a source-vs-target row count
   sanity check.

`mprAll/mprAtk/mprDef` (Layer 1) and `GlickoRatingHistory` (Layer 2) are
untouched by this script — they're computed by later, separate jobs.
