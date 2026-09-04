"use client";

import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { formatDate, formatDecimal } from "@/lib/format";

type HistoryPoint = {
  ratingPeriodEnd: string | Date;
  rating: number;
  ratingDeviation: number;
  volatility: number;
  mapsInPeriod: number;
  usedMprWeighting: boolean;
};

// Single hue (dataviz skill's reference palette, categorical slot 1 /
// sequential default): the rating line and its ±RD uncertainty band are
// the same series, so one color — never a second hue for the band.
const LINE_COLOR = "#2a78d6";

type ChartRow = {
  date: string;
  ts: number;
  rating: number;
  band: [number, number];
  ratingDeviation: number;
  mapsInPeriod: number;
  usedMprWeighting: boolean;
};

function CustomTooltip({ active, payload }: { active?: boolean; payload?: { payload: ChartRow }[] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-md border bg-background px-3 py-2 text-xs shadow-md">
      <div className="font-medium">{p.date}</div>
      <div>
        Rating: <span className="tabular-nums">{formatDecimal(p.rating, 0)}</span> ±
        {formatDecimal(p.ratingDeviation, 0)}
      </div>
      <div className="text-muted-foreground">{p.mapsInPeriod} maps this period</div>
      {!p.usedMprWeighting && <div className="text-muted-foreground">Partial MPR data this period</div>}
    </div>
  );
}

export function RatingChart({ history }: { history: HistoryPoint[] }) {
  if (history.length === 0) {
    return <p className="text-sm text-muted-foreground">No rated periods yet.</p>;
  }

  const data: ChartRow[] = history.map((h) => {
    const date = typeof h.ratingPeriodEnd === "string" ? h.ratingPeriodEnd : h.ratingPeriodEnd.toISOString();
    return {
      date: formatDate(date),
      ts: new Date(date).getTime(),
      rating: h.rating,
      band: [h.rating - h.ratingDeviation, h.rating + h.ratingDeviation],
      ratingDeviation: h.ratingDeviation,
      mapsInPeriod: h.mapsInPeriod,
      usedMprWeighting: h.usedMprWeighting,
    };
  });

  // Split into contiguous same-usedMprWeighting runs so the line can be
  // dashed only where MPR coverage was partial that period — one overlap
  // point per boundary keeps the segments visually connected.
  const segments: ChartRow[][] = [];
  for (let i = 0; i < data.length; i++) {
    if (i === 0 || data[i].usedMprWeighting !== data[i - 1].usedMprWeighting) {
      segments.push(i === 0 ? [data[i]] : [data[i - 1], data[i]]);
    } else {
      segments[segments.length - 1].push(data[i]);
    }
  }

  return (
    <div>
      <ResponsiveContainer width="100%" height={320}>
        <ComposedChart data={data} margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
          <CartesianGrid strokeDasharray="0" stroke="var(--border)" vertical={false} />
          {/* Numeric time axis, not categorical: each styled segment below
              gets its own `data` array (Recharts' standard technique for a
              multi-style line), which breaks a category axis (it unions
              per-segment category domains, duplicating ticks) but works
              correctly against a shared numeric domain. */}
          <XAxis
            dataKey="ts"
            type="number"
            domain={["dataMin", "dataMax"]}
            tickFormatter={(ts: number) => formatDate(new Date(ts))}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={{ stroke: "var(--border)" }}
          />
          <YAxis
            domain={["auto", "auto"]}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
            width={40}
          />
          <Tooltip content={<CustomTooltip />} />
          <Area
            dataKey="band"
            stroke="none"
            fill={LINE_COLOR}
            fillOpacity={0.1}
            isAnimationActive={false}
          />
          {segments.map((seg, i) => (
            <Line
              key={i}
              data={seg}
              dataKey="rating"
              stroke={LINE_COLOR}
              strokeWidth={2}
              strokeDasharray={seg[0].usedMprWeighting ? undefined : "5 4"}
              dot={false}
              isAnimationActive={false}
              connectNulls
            />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
      <p className="mt-1 text-xs text-muted-foreground">
        Shaded band = ±rating deviation (uncertainty). Dashed segments = period had incomplete MPR
        coverage, fell back to plain win/loss weighting.
      </p>
    </div>
  );
}
