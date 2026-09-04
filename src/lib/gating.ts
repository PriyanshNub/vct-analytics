/**
 * The flag-gating contract (PLANNING.md §4), implemented once and reused
 * by every API route that touches a performance- or economy-derived stat.
 *
 * Rule: a gated stat is never silently coerced to 0 or dropped. It's
 * always shaped as { value, available } so a client can render "—"
 * instead of a fabricated number.
 *
 * Verified against the real data before writing this (see the approved
 * plan): killsAll/deathsAll/assistsAll are populated on 100% of player_map
 * rows regardless of performanceAvailable — they are NOT gated. Rating/
 * ACS/ADR/KAST/HS%/FK/FD/multikills/clutches ARE gated by
 * performanceAvailable (some columns leak through on a minority of
 * "unavailable" rows — a known source-data quirk — but the flag is the
 * contract everyone downstream relies on, so it wins regardless).
 * econ/loadout/bank are gated by economyAvailable.
 */

export type Gated<T> = { value: T | null; available: boolean };

export function gated<T>(value: T | null | undefined, available: boolean): Gated<T> {
  return { value: available && value !== undefined && value !== null ? value : null, available };
}

/** Stat fields gated by maps.performanceAvailable. */
export const PERFORMANCE_FIELDS = [
  "ratingAll",
  "acsAll",
  "adrAll",
  "kastAll",
  "hsPctAll",
  "fkAll",
  "fdAll",
  "twoK",
  "threeK",
  "fourK",
  "fiveK",
  "clutch1v1",
  "clutch1v2",
  "clutch1v3",
  "clutch1v4",
  "clutch1v5",
  "mprAll",
] as const;

/** Stat fields gated by maps.economyAvailable. */
export const ECONOMY_FIELDS = ["econ"] as const;

/** Fields that are always populated regardless of either flag — never gated. */
export const OVERVIEW_FIELDS = ["killsAll", "deathsAll", "assistsAll"] as const;

/**
 * Aggregate a numeric stat across a set of rows that carry both the value
 * and the row's performanceAvailable flag, returning a gated average plus
 * the sample size so a client can show "based on N of M maps" rather than
 * imply full coverage.
 */
export function gatedAverage(
  rows: { value: number | null; performanceAvailable: boolean }[],
): Gated<number> & { mapsCounted: number; mapsTotal: number } {
  const counted = rows.filter((r) => r.performanceAvailable && r.value !== null);
  const mapsTotal = rows.length;
  const mapsCounted = counted.length;
  if (mapsCounted === 0) {
    return { value: null, available: false, mapsCounted, mapsTotal };
  }
  const sum = counted.reduce((acc, r) => acc + (r.value as number), 0);
  return { value: sum / mapsCounted, available: true, mapsCounted, mapsTotal };
}
