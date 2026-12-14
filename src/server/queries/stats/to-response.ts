import type { Gated } from "@/lib/gating";
import type { StatsParams } from "./params";
import { divisorColumn, type StatsRow } from "./sql";

// Turns a database row into the API shape. Every stat that might be missing
// is { value, available }, so the UI shows "—" instead of a made-up zero.

const UNAVAILABLE: Gated = { value: null, available: false };

export function toStatLine(row: StatsRow, { view, statset, side }: StatsParams) {
  const column = divisorColumn(view);
  const divisor = column ? Number(row[column]) || 1 : 1;
  const maps = Number(row.maps);
  const hasPerformance = Number(row.perfMaps) > 0;
  // OP, multi-kills, clutches, econ and MPR have no attack/defense split in
  // the source, so a side filter must hide them rather than show totals.
  const bothSides = side === "both";

  /** A counting stat: divided according to the view. */
  const count = (raw: bigint | number | null, available = true): Gated =>
    available && raw !== null ? { value: Number(raw) / divisor, available: true } : UNAVAILABLE;

  /** A rate stat: already an average, so report how many maps it covers. */
  const rate = (value: number | null, mapsCounted: bigint, allowed = true) => {
    const available = allowed && Number(mapsCounted) > 0;
    return { value: available ? value : null, available, mapsCounted: Number(mapsCounted), mapsTotal: maps };
  };

  const kills = Number(row.kills);
  const deaths = Number(row.deaths);
  const base = {
    id: row.id,
    handle: row.handle,
    country: row.country,
    maps,
    series: Number(row.series),
    rounds: Number(row.rounds),
    kills: count(row.kills),
    deaths: count(row.deaths),
    assists: count(row.assists),
    kd: deaths > 0 ? kills / deaths : kills,
    glicko: {
      rating: row.currentGlickoRating,
      rd: row.currentGlickoRD,
      available: row.currentGlickoRating !== null,
    },
  };

  const standard = () => ({
    fk: count(row.fk, hasPerformance),
    fd: count(row.fd, hasPerformance),
    op: count(row.op, hasPerformance && bothSides),
    acs: rate(row.acs, row.perfMaps),
    adr: rate(row.adr, row.perfMaps),
    kast: rate(row.kast, row.perfMaps),
    rating: rate(row.rating, row.perfMaps),
    hsPct: rate(row.hsPct, row.perfMaps),
  });

  const multiClutch = () => {
    const sided = (raw: bigint | null) => count(raw, hasPerformance && bothSides);
    return {
      twoK: sided(row.twoK),
      threeK: sided(row.threeK),
      fourK: sided(row.fourK),
      fiveK: sided(row.fiveK),
      clutch1v1: sided(row.clutch1v1),
      clutch1v2: sided(row.clutch1v2),
      clutch1v3: sided(row.clutch1v3),
      clutch1v4: sided(row.clutch1v4),
      clutch1v5: sided(row.clutch1v5),
    };
  };

  const advanced = () => ({
    econ: rate(row.econ, row.econMaps, bothSides),
    mpr: rate(row.mpr, row.perfMaps, bothSides),
  });

  if (statset === "standard") return { ...base, ...standard() };
  if (statset === "multi_clutch") return { ...base, ...multiClutch() };
  return { ...base, ...standard(), ...advanced() };
}

type CountStat = "kills" | "deaths" | "assists";
type StandardStat = "fk" | "fd" | "op" | "acs" | "adr" | "kast" | "rating" | "hsPct";
type MultiClutchStat =
  | "twoK" | "threeK" | "fourK" | "fiveK"
  | "clutch1v1" | "clutch1v2" | "clutch1v3" | "clutch1v4" | "clutch1v5";
type AdvancedStat = "econ" | "mpr";

/** What the client receives: stats outside the chosen statset are absent. */
export type StatLine = {
  id: number;
  handle: string;
  country: string | null;
  maps: number;
  series: number;
  rounds: number;
  kd: number;
  glicko: { rating: number | null; rd: number | null; available: boolean };
} & Record<CountStat, Gated> &
  Partial<Record<StandardStat | MultiClutchStat | AdvancedStat, Gated>>;
