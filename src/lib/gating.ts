/**
 * The flag-gating rule (PLANNING.md §4): a stat the source didn't record is
 * never turned into 0 or silently dropped. It is always { value, available }
 * so the UI can show "—".
 *
 * Which flag gates what (checked against the real data):
 *  - kills / deaths / assists: always present, never gated.
 *  - rating, ACS, ADR, KAST, HS%, FK/FD, multikills, clutches, MPR:
 *    maps.performanceAvailable (the flag wins even if a column has a value).
 *  - econ: maps.economyAvailable.
 */
export type Gated = {
  value: number | null;
  available: boolean;
  /** Set on averages, to show "based on N of M maps". */
  mapsCounted?: number;
  mapsTotal?: number;
};

export function gated(value: number | null | undefined, available: boolean): Gated {
  return { value: available ? (value ?? null) : null, available };
}

/** Average over the maps whose flag is on, plus how many maps that was. */
export function gatedAverage(rows: { value: number | null; performanceAvailable: boolean }[]): Gated {
  const counted = rows.filter((r) => r.performanceAvailable && r.value !== null);
  const sum = counted.reduce((total, r) => total + (r.value as number), 0);
  return {
    value: counted.length ? sum / counted.length : null,
    available: counted.length > 0,
    mapsCounted: counted.length,
    mapsTotal: rows.length,
  };
}
