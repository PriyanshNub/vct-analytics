import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleApiRoute, NotFoundError } from "@/lib/api-response";
import { gated, gatedAverage } from "@/lib/gating";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApiRoute(async () => {
    const { id: idParam } = await params;
    const id = Number(idParam);
    if (!Number.isInteger(id)) throw new NotFoundError(`Invalid player id "${idParam}"`);

    const player = await prisma.player.findUnique({ where: { id } });
    if (!player) throw new NotFoundError(`Player ${id} not found`);

    const [mapStats, latestStint, glickoHistory] = await Promise.all([
      prisma.playerMapStat.findMany({
        where: { playerId: id },
        include: { map: { select: { performanceAvailable: true, economyAvailable: true } } },
      }),
      prisma.playerTeamStint.findFirst({
        where: { playerId: id },
        orderBy: { startDate: "desc" },
        include: { team: { select: { id: true, name: true, country: true } } },
      }),
      prisma.glickoRatingHistory.findMany({
        where: { playerId: id },
        orderBy: { ratingPeriodEnd: "asc" },
        select: {
          ratingPeriodEnd: true,
          rating: true,
          ratingDeviation: true,
          volatility: true,
          mapsInPeriod: true,
          usedMprWeighting: true,
        },
      }),
    ]);

    const perfRows = (field: "ratingAll" | "acsAll" | "adrAll" | "kastAll" | "hsPctAll" | "fkAll" | "fdAll" | "mprAll") =>
      mapStats.map((m) => ({ value: m[field], performanceAvailable: m.map.performanceAvailable }));

    const sumGated = (field: "twoK" | "threeK" | "fourK" | "fiveK" | "clutch1v1" | "clutch1v2" | "clutch1v3" | "clutch1v4" | "clutch1v5") => {
      const rows = mapStats.filter((m) => m.map.performanceAvailable);
      const mapsCounted = rows.length;
      if (mapsCounted === 0) return { value: null, available: false };
      const sum = rows.reduce((acc, m) => acc + (m[field] ?? 0), 0);
      return { value: sum, available: true };
    };

    const econRows = mapStats.map((m) => ({ value: m.econ, performanceAvailable: m.map.economyAvailable }));

    const kills = mapStats.reduce((acc, m) => acc + (m.killsAll ?? 0), 0);
    const deaths = mapStats.reduce((acc, m) => acc + (m.deathsAll ?? 0), 0);
    const assists = mapStats.reduce((acc, m) => acc + (m.assistsAll ?? 0), 0);

    return NextResponse.json({
      id: player.id,
      handle: player.handle,
      country: player.country,
      currentTeam: latestStint
        ? { id: latestStint.team.id, name: latestStint.team.name, country: latestStint.team.country }
        : null,
      stats: {
        maps: mapStats.length,
        kills,
        deaths,
        assists,
        kd: deaths > 0 ? kills / deaths : kills,
        rating: gatedAverage(perfRows("ratingAll")),
        mpr: gatedAverage(perfRows("mprAll")),
        acs: gatedAverage(perfRows("acsAll")),
        adr: gatedAverage(perfRows("adrAll")),
        kast: gatedAverage(perfRows("kastAll")),
        hsPct: gatedAverage(perfRows("hsPctAll")),
        fk: gatedAverage(perfRows("fkAll")),
        fd: gatedAverage(perfRows("fdAll")),
        econ: gatedAverage(econRows),
        multikills: {
          twoK: sumGated("twoK"),
          threeK: sumGated("threeK"),
          fourK: sumGated("fourK"),
          fiveK: sumGated("fiveK"),
        },
        clutches: {
          v1: sumGated("clutch1v1"),
          v2: sumGated("clutch1v2"),
          v3: sumGated("clutch1v3"),
          v4: sumGated("clutch1v4"),
          v5: sumGated("clutch1v5"),
        },
      },
      glicko: {
        current: gated(player.currentGlickoRating, player.currentGlickoRating !== null),
        currentRd: gated(player.currentGlickoRD, player.currentGlickoRD !== null),
        updatedAt: player.glickoUpdatedAt,
        history: glickoHistory,
      },
    });
  });
}
