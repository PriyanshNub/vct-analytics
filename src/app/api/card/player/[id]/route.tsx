import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { getPlayerCard } from "@/lib/queries/player-card";
import { loadCardFonts } from "@/lib/card-fonts";
import { CardRadarChart } from "@/components/card-radar-chart";
import { countryFlag, formatDecimal, formatNumber } from "@/lib/format";

const WIDTH = 900;
const HEIGHT = 1000;
const ACCENT = "#2a78d6"; // dataviz skill's reference palette, categorical slot 1

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width: "20%", padding: "12px 0" }}>
      <span style={{ fontSize: 15, color: "#a3a3a3" }}>{label}</span>
      <span style={{ fontSize: 30, color: "#f5f5f5", fontWeight: 700 }}>{value}</span>
    </div>
  );
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id)) {
    return new Response("Invalid player id", { status: 400 });
  }

  const card = await getPlayerCard(id);
  if (!card) {
    return new Response("Player not found", { status: 404 });
  }

  const fonts = await loadCardFonts();
  const s = card.stats;
  const fmt = (stat: { value: number | null; available: boolean }, digits = 1, suffix = "") =>
    stat.available && stat.value !== null ? `${formatDecimal(stat.value, digits)}${suffix}` : "—";

  return new ImageResponse(
    (
      <div
        style={{
          width: WIDTH,
          height: HEIGHT,
          display: "flex",
          flexDirection: "column",
          background: "linear-gradient(180deg, #141414 0%, #0a0a0a 100%)",
          fontFamily: "Inter",
          padding: 48,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 16 }}>
            <span style={{ fontSize: 56, fontWeight: 700, color: "#f5f5f5" }}>
              {countryFlag(card.country)} {card.handle}
            </span>
            {card.role && (
              <span
                style={{
                  fontSize: 20,
                  color: "#a3a3a3",
                  border: "1px solid #3a3a3a",
                  borderRadius: 6,
                  padding: "4px 12px",
                }}
              >
                {card.role}
              </span>
            )}
          </div>
          <span style={{ fontSize: 20, color: "#a3a3a3", marginTop: 8 }}>
            {formatNumber(card.maps)} maps · K/D {formatDecimal(card.kd)}
          </span>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", marginTop: 32, borderTop: "1px solid #2a2a2a" }}>
          <Stat label="ACS" value={fmt(s.acs)} />
          <Stat label="ADR" value={fmt(s.adr)} />
          <Stat label="KAST" value={fmt(s.kast, 1, "%")} />
          <Stat label="HS%" value={fmt(s.hsPct, 1, "%")} />
          <Stat label="Clutch%" value={s.clutchPct.available && s.clutchPct.value !== null ? `${formatDecimal(s.clutchPct.value * 100, 1)}%` : "—"} />
        </div>

        <div style={{ display: "flex", justifyContent: "center", marginTop: 48 }}>
          <CardRadarChart metrics={card.radar} accentColor={ACCENT} />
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
          <span>Entry / Trading / Clutch / Utility / Consistency — career percentile vs. all tier-1 players</span>
        </div>
      </div>
    ),
    { width: WIDTH, height: HEIGHT, fonts },
  );
}
