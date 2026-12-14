import { gridPolygon, dataPolygon, axisLines, labelPositions, type RadarMetric } from "@/lib/card-radar";

const SIZE = 420;
const CENTER = SIZE / 2;
const MAX_RADIUS = 150;

/**
 * The radar chart, as JSX for Satori (next/og's ImageResponse renderer).
 * Satori's SVG support doesn't reliably cover <text>, so axis labels are
 * separate absolutely-positioned <div>s layered over the SVG using the
 * same trig from src/lib/card-radar.ts — not text nodes inside the SVG.
 */
export function CardRadarChart({ metrics, accentColor }: { metrics: RadarMetric[]; accentColor: string }) {
  const rings = [50, 100, 150].map((r) => gridPolygon(CENTER, CENTER, r));
  const spokes = axisLines(CENTER, CENTER, MAX_RADIUS);
  const data = dataPolygon(CENTER, CENTER, MAX_RADIUS, metrics);
  const labels = labelPositions(CENTER, CENTER, MAX_RADIUS + 38, metrics);

  return (
    <div style={{ position: "relative", width: SIZE, height: SIZE, display: "flex" }}>
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
        {rings.map((points, i) => (
          <polygon key={i} points={points} fill="none" stroke="#3a3a3a" strokeWidth={1} />
        ))}
        {spokes.map(([x1, y1, x2, y2], i) => (
          <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#3a3a3a" strokeWidth={1} />
        ))}
        <polygon points={data} fill={accentColor} fillOpacity={0.35} stroke={accentColor} strokeWidth={2.5} />
      </svg>
      {labels.map((l) => (
        <div
          key={l.label}
          style={{
            position: "absolute",
            left: l.x,
            top: l.y,
            transform: "translate(-50%, -50%)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            width: 90,
          }}
        >
          <span style={{ fontSize: 15, color: "#a3a3a3", fontWeight: 700 }}>{l.label}</span>
          <span style={{ fontSize: 15, color: "#f5f5f5", fontWeight: 700 }}>
            {l.score !== null ? Math.round(l.score) : "—"}
          </span>
        </div>
      ))}
    </div>
  );
}
