import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { getTeamCard } from "@/lib/queries/team-card";
import { loadCardFonts } from "@/lib/card-fonts";
import { CardRadarChart } from "@/components/card-radar-chart";
import { countryFlag, formatDecimal, formatNumber } from "@/lib/format";

const WIDTH = 900;
const HEIGHT = 1000;
const ACCENT = "#eb6834"; // dataviz skill's reference palette, categorical slot 2 — teams get a
// distinct accent from the player card's blue, still validated for the same theme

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
    return new Response("Invalid team id", { status: 400 });
  }

  const card = await getTeamCard(id);
  if (!card) {
    return new Response("Team not found", { status: 404 });
  }

  const fonts = await loadCardFonts();
  const s = card.stats;
  const pct = (stat: { value: number | null; available: boolean }) =>
    stat.available && stat.value !== null ? `${formatDecimal(stat.value * 100, 1)}%` : "—";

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
          <span style={{ fontSize: 56, fontWeight: 700, color: "#f5f5f5" }}>
            {countryFlag(card.country)} {card.name}
          </span>
          <span style={{ fontSize: 20, color: "#a3a3a3", marginTop: 8 }}>
            {formatNumber(card.maps)} maps · Round diff {s.roundDiff >= 0 ? "+" : ""}
            {s.roundDiff}
          </span>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", marginTop: 32, borderTop: "1px solid #2a2a2a" }}>
          <Stat label="Map win%" value={pct(s.mapWinRate)} />
          <Stat label="Attack win%" value={pct(s.attackWinRate)} />
          <Stat label="Defense win%" value={pct(s.defenseWinRate)} />
          <Stat label="Pistol win%" value={pct(s.pistolWinRate)} />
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
          <span>Attack / Defense / Pistols / Firepower / Consistency — percentile vs. all tier-1 teams</span>
        </div>
      </div>
    ),
    { width: WIDTH, height: HEIGHT, fonts },
  );
}
