# RUNBOOK — Shutdown / Cold Start

Assumes the project is already set up (dependencies installed, `.duckdb`
file present, engine already built at least once). For full first-time
setup, see `DOCS.md` §7.

## Shutdown (clean)

1. **Stop the dev server** — in its terminal, `Ctrl+C`. If it's
   detached/backgrounded and you don't have that terminal:
   ```bash
   lsof -ti :3000 | xargs kill
   ```
   Verify: `lsof -i :3000` prints nothing.

2. **Stop Postgres:**
   ```bash
   docker compose down
   ```
   (Data persists in the `vct_postgres_data` volume — this does not
   delete anything.) Verify: `docker compose ps` shows no running
   services.

## Cold start (after a full reboot)

Run in this order:

1. **Start Postgres:**
   ```bash
   docker compose up -d
   ```
   Verify:
   ```bash
   docker exec vct-analytics-postgres pg_isready -U vct -d vct_analytics
   # -> "accepting connections"
   ```

2. **Start the dev server:**
   ```bash
   npm run dev
   ```
   Verify: terminal prints `Ready in <N>ms` and `Local:
   http://localhost:3000`. Open that URL — the home page should show
   real leaderboard data, not an empty/error state.

That's it for a normal day-to-day restart — the database volume, the
loaded data, the computed MPR/Glicko ratings, and the built C++ binary
all persist across a reboot. **Nothing else needs to be re-run.**

## Only re-run these if the data or code actually changed

| When | Command |
|---|---|
| Schema changed (`prisma/schema.prisma` edited) | `npx prisma migrate deploy` then `npx prisma generate` |
| Fresh `.duckdb` snapshot dropped in | `npm run etl` → `npm run mpr` → rebuild + rerun the engine (below) |
| `engine/src/*` edited | `cmake --build engine/build` then rerun it |

Rebuild + rerun the C++ engine:
```bash
cmake --build engine/build
export DATABASE_URL="postgresql://vct:vct_dev_password@localhost:5432/vct_analytics?schema=public"
./engine/build/glicko_engine
```
Verify: it prints a summary line ending in `"... games processed"` with
no errors.

## If the dev server is serving stale behavior

A known Turbopack caching quirk (not a code bug) — restart it:
```bash
lsof -ti :3000 | xargs kill
npm run dev
```
