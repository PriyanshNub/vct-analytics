/**
 * Polygon math for the 5-axis radar chart on player/team cards. Plain
 * trig, no charting library — Satori (the renderer behind ImageResponse)
 * only supports basic inline SVG primitives, so the polygon points are
 * computed here and handed to a <polygon> element directly.
 */

export type RadarMetric = { label: string; score: number | null }; // score: 0-100, null = "—" (not enough data)

const AXES = 5;

/** angle for axis i, starting at the top (-90deg) going clockwise. */
function angleFor(i: number): number {
  return -Math.PI / 2 + (i * 2 * Math.PI) / AXES;
}

/** Point on the unit circle * radius, centered at (cx, cy). */
function pointAt(cx: number, cy: number, radius: number, angle: number): [number, number] {
  return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
}

/** The pentagon outline at a given radius (used for the grid rings). */
export function gridPolygon(cx: number, cy: number, radius: number): string {
  return Array.from({ length: AXES }, (_, i) => pointAt(cx, cy, radius, angleFor(i)))
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");
}

/** The data polygon: each axis scaled by score/100 * maxRadius. Missing
 *  (null) scores plot at the center (0) rather than being dropped, since
 *  a 5-axis polygon needs a point per axis to stay a pentagon shape —
 *  the axis label still shows "—" so it's not misread as a real zero. */
export function dataPolygon(cx: number, cy: number, maxRadius: number, metrics: RadarMetric[]): string {
  return metrics
    .map((m, i) => pointAt(cx, cy, maxRadius * ((m.score ?? 0) / 100), angleFor(i)))
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");
}

/** Label anchor points, placed just outside the outer ring. */
export function labelPositions(cx: number, cy: number, radius: number, metrics: RadarMetric[]) {
  return metrics.map((m, i) => {
    const [x, y] = pointAt(cx, cy, radius, angleFor(i));
    return { label: m.label, score: m.score, x, y, angle: angleFor(i) };
  });
}

/** Axis spoke lines from center to the outer ring. */
export function axisLines(cx: number, cy: number, radius: number): [number, number, number, number][] {
  return Array.from({ length: AXES }, (_, i) => {
    const [x, y] = pointAt(cx, cy, radius, angleFor(i));
    return [cx, cy, x, y] as [number, number, number, number];
  });
}

/** Percentile rank (0-1, from SQL PERCENT_RANK()) -> 0-100 scale. Replaced
 *  an earlier z-score * 15 + 50 approach: that compared each player's
 *  *multi-map average* against the population's *per-map* mean/stdev — a
 *  grain mismatch that understated real spread (an average has far less
 *  variance than a single map) and left almost everyone clustered near 50
 *  regardless of how they actually ranked. Percentile rank is computed
 *  directly against the population of other players'/teams' own averages,
 *  so the full 0-100 range gets used the way "percentile" actually means:
 *  the best in the dataset scores near 100, not just whoever is a few
 *  standard deviations out. */
export function pctTo100(percentRank: number): number {
  return Math.max(0, Math.min(100, percentRank * 100));
}
