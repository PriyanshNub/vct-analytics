import { createColumnHelper, type ColumnDef } from "@tanstack/react-table";
import { EntityLink } from "@/components/shared/entity-link";
import { StatCell } from "@/components/shared/stat-cell";
import { formatDecimal, formatNumber, formatSourcePercent } from "@/lib/format";
import type { StatLine } from "@/server/queries/stats";
import type { StatsFilters } from "./use-stats-filters";

const column = createColumnHelper<StatLine>();

type StatKey =
  | "kills" | "deaths" | "assists" | "fk" | "fd" | "op"
  | "twoK" | "threeK" | "fourK" | "fiveK"
  | "clutch1v1" | "clutch1v2" | "clutch1v3" | "clutch1v4" | "clutch1v5"
  | "acs" | "adr" | "kast" | "rating" | "hsPct" | "econ" | "mpr";

const whole = (v: number) => formatNumber(Math.round(v));
const decimals = (digits: number) => (v: number) => formatDecimal(v, digits);

/** Header and number format of every stat column. */
const STATS: Record<StatKey, [header: string, format: (v: number) => string]> = {
  kills: ["K", whole],
  deaths: ["D", whole],
  assists: ["A", whole],
  fk: ["FK", whole],
  fd: ["FD", whole],
  op: ["OP", whole],
  twoK: ["2K", whole],
  threeK: ["3K", whole],
  fourK: ["4K", whole],
  fiveK: ["5K", whole],
  clutch1v1: ["1v1", whole],
  clutch1v2: ["1v2", whole],
  clutch1v3: ["1v3", whole],
  clutch1v4: ["1v4", whole],
  clutch1v5: ["1v5", whole],
  acs: ["ACS", decimals(1)],
  adr: ["ADR", decimals(1)],
  kast: ["KAST", formatSourcePercent],
  rating: ["Rtg", decimals(2)],
  hsPct: ["HS%", formatSourcePercent],
  econ: ["Econ", decimals(1)],
  mpr: ["MPR", decimals(3)],
};

/** Which stat columns each "Stats" tab shows, after the common ones. */
const STATSETS: Record<StatsFilters["statset"], StatKey[]> = {
  standard: ["fk", "fd", "op", "acs", "adr", "kast", "rating", "hsPct"],
  multi_clutch: [
    "twoK", "threeK", "fourK", "fiveK",
    "clutch1v1", "clutch1v2", "clutch1v3", "clutch1v4", "clutch1v5",
  ],
  advanced: ["fk", "fd", "acs", "adr", "kast", "econ", "mpr"],
};

function statColumn(key: StatKey) {
  const [header, format] = STATS[key];
  return column.accessor((row) => row[key]?.value ?? null, {
    id: key,
    header,
    cell: (info) => <StatCell stat={info.row.original[key]} format={format} />,
  });
}

/** This project's own Glicko-2 rating, with its uncertainty (players only). */
const glickoColumn = column.accessor((row) => row.glicko.rating, {
  id: "glickoRating",
  header: "Glicko",
  cell: (info) => {
    const { rating, rd } = info.row.original.glicko;
    if (rating === null) return <span className="text-muted-foreground">—</span>;
    return (
      <span>
        {formatDecimal(rating, 0)} <span className="text-xs text-muted-foreground">±{formatDecimal(rd ?? 0, 0)}</span>
      </span>
    );
  },
});

export function buildColumns(
  statset: StatsFilters["statset"],
  show: StatsFilters["show"],
  rankOffset: number,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): ColumnDef<StatLine, any>[] {
  return [
    column.display({ id: "rank", header: "#", cell: (info) => rankOffset + info.row.index + 1 }),
    column.accessor("handle", {
      header: show === "teams" ? "Team" : "Player",
      cell: (info) => (
        <EntityLink
          kind={show}
          id={info.row.original.id}
          name={info.getValue()}
          country={show === "players" ? info.row.original.country : null}
          className="font-medium"
        />
      ),
    }),
    ...(show === "players" ? [glickoColumn] : []),
    column.accessor("series", { header: "Ser", cell: (info) => formatNumber(info.getValue()) }),
    column.accessor("maps", { header: "Maps", cell: (info) => formatNumber(info.getValue()) }),
    column.accessor("rounds", { header: "Rds", cell: (info) => formatNumber(info.getValue()) }),
    ...(["kills", "deaths", "assists", ...STATSETS[statset]] as StatKey[]).map(statColumn),
  ];
}
