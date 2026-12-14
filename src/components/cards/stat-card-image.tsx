import { CardRadarChart } from "@/components/cards/card-radar-chart";
import type { RadarMetric } from "@/lib/card-radar";

export const CARD_SIZE = { width: 900, height: 1000 };

/**
 * The layout of both downloadable cards. Rendered to PNG by Satori
 * (next/og), which supports only inline styles and flexbox, so no Tailwind.
 */
export function StatCardImage({
  title,
  badge,
  subtitle,
  stats,
  radar,
  accent,
  footer,
}: {
  title: string;
  badge?: string | null;
  subtitle: string;
  stats: { label: string; value: string }[];
  radar: RadarMetric[];
  accent: string;
  footer: string;
}) {
  return (
    <div
      style={{
        ...CARD_SIZE,
        display: "flex",
        flexDirection: "column",
        background: "linear-gradient(180deg, #141414 0%, #0a0a0a 100%)",
        fontFamily: "Inter",
        padding: 48,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 16 }}>
          <span style={{ fontSize: 56, fontWeight: 700, color: "#f5f5f5" }}>{title}</span>
          {badge && (
            <span
              style={{ fontSize: 20, color: "#a3a3a3", border: "1px solid #3a3a3a", borderRadius: 6, padding: "4px 12px" }}
            >
              {badge}
            </span>
          )}
        </div>
        <span style={{ fontSize: 20, color: "#a3a3a3", marginTop: 8 }}>{subtitle}</span>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", marginTop: 32, borderTop: "1px solid #2a2a2a" }}>
        {stats.map((stat) => (
          <div key={stat.label} style={{ display: "flex", flexDirection: "column", width: "20%", padding: "12px 0" }}>
            <span style={{ fontSize: 15, color: "#a3a3a3" }}>{stat.label}</span>
            <span style={{ fontSize: 30, color: "#f5f5f5", fontWeight: 700 }}>{stat.value}</span>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", justifyContent: "center", marginTop: 48 }}>
        <CardRadarChart metrics={radar} accentColor={accent} />
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          borderTop: "1px solid #2a2a2a",
          paddingTop: 16,
          marginTop: "auto",
          fontSize: 16,
          color: "#6b6b6b",
        }}
      >
        <span>vct-analytics</span>
        <span>{footer}</span>
      </div>
    </div>
  );
}
