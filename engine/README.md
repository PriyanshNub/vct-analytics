# engine

C++ Glicko-2 rating engine — **not yet implemented** (Phase 1, later prompt).

Per `PLANNING.md` §2–3: this will be a standalone, batch-run binary that
connects directly to Postgres via `libpqxx`, reads each player's
chronological map history (weighted by `PlayerMapStat.mprAll`/`mprAtk`/
`mprDef` rather than plain win/loss), computes Glicko-2 rating updates per
rating period (one period = one event), and writes the results into
`GlickoRatingHistory` plus the denormalized `Player.currentGlicko*` cache
fields.

Nothing here yet — this README is a placeholder marking where that work
lands.
