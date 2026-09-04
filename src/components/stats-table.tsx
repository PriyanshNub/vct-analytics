"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { StatCell } from "@/components/stat-cell";
import { formatDecimal, formatNumber, countryFlag } from "@/lib/format";

type Gated = { value: number | null; available: boolean; mapsCounted?: number; mapsTotal?: number };
type View = "totals" | "per_map" | "per_series" | "per_round";
type Statset = "standard" | "multi_clutch" | "advanced";

type Row = {
  id: number;
  handle: string;
  country: string | null;
  maps: number;
  series: number;
  rounds: number;
  kills: Gated;
  deaths: Gated;
  assists: Gated;
  kd: number;
  fk?: Gated;
  fd?: Gated;
  op?: Gated;
  acs?: Gated;
  adr?: Gated;
  kast?: Gated;
  rating?: Gated;
  hsPct?: Gated;
  twoK?: Gated;
  threeK?: Gated;
  fourK?: Gated;
  fiveK?: Gated;
  clutch1v1?: Gated;
  clutch1v2?: Gated;
  clutch1v3?: Gated;
  clutch1v4?: Gated;
  clutch1v5?: Gated;
  econ?: Gated;
  mpr?: Gated;
  glicko?: { rating: number | null; rd: number | null; available: boolean };
};

const VIEWS: { value: View; label: string }[] = [
  { value: "totals", label: "Totals" },
  { value: "per_map", label: "Per Map" },
  { value: "per_series", label: "Per Series" },
  { value: "per_round", label: "Per Round" },
];

const STATSETS: { value: Statset; label: string }[] = [
  { value: "standard", label: "Standard" },
  { value: "multi_clutch", label: "Multi & Clutch" },
  { value: "advanced", label: "Advanced" },
];

const colHelper = createColumnHelper<Row>();

const numFmt = (digits = 1) => (v: number | null) => (v === null ? "—" : formatDecimal(v, digits));
const intFmt = (v: number | null) => (v === null ? "—" : formatNumber(Math.round(v)));

function statCol(key: keyof Row, label: string, format: (v: number | null) => string) {
  return colHelper.accessor((row) => (row[key] as Gated | undefined)?.value ?? null, {
    id: key,
    header: label,
    cell: (info) => <StatCell stat={info.row.original[key] as Gated} format={(v) => format(Number(v))} />,
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildColumns(statset: Statset): ColumnDef<Row, any>[] {
  const base = [
    colHelper.display({
      id: "rank",
      header: "#",
      cell: (info) => info.row.index + 1,
    }),
    colHelper.accessor("handle", {
      header: "Player",
      cell: (info) => (
        <Link href={`/players/${info.row.original.id}`} className="font-medium text-primary hover:underline">
          {countryFlag(info.row.original.country)} {info.getValue()}
        </Link>
      ),
    }),
    colHelper.accessor("series", { header: "Ser", cell: (info) => formatNumber(info.getValue()) }),
    colHelper.accessor("maps", { header: "Maps", cell: (info) => formatNumber(info.getValue()) }),
    colHelper.accessor("rounds", { header: "Rds", cell: (info) => formatNumber(info.getValue()) }),
    statCol("kills", "K", intFmt),
    statCol("deaths", "D", intFmt),
    statCol("assists", "A", intFmt),
  ];

  if (statset === "standard") {
    return [
      ...base,
      statCol("fk", "FK", intFmt),
      statCol("fd", "FD", intFmt),
      statCol("op", "OP", intFmt),
      statCol("acs", "ACS", numFmt(1)),
      statCol("adr", "ADR", numFmt(1)),
      statCol("kast", "KAST", (v) => (v === null ? "—" : `${formatDecimal(v, 1)}%`)),
      statCol("rating", "Rtg", numFmt(2)),
      statCol("hsPct", "HS%", (v) => (v === null ? "—" : `${formatDecimal(v, 1)}%`)),
    ];
  }

  if (statset === "multi_clutch") {
    return [
      ...base,
      statCol("twoK", "2K", intFmt),
      statCol("threeK", "3K", intFmt),
      statCol("fourK", "4K", intFmt),
      statCol("fiveK", "5K", intFmt),
      statCol("clutch1v1", "1v1", intFmt),
      statCol("clutch1v2", "1v2", intFmt),
      statCol("clutch1v3", "1v3", intFmt),
      statCol("clutch1v4", "1v4", intFmt),
      statCol("clutch1v5", "1v5", intFmt),
    ];
  }

  // advanced — MPR and Glicko labeled distinctly, never confused with the
  // source `rating` column.
  return [
    ...base,
    statCol("fk", "FK", intFmt),
    statCol("fd", "FD", intFmt),
    statCol("acs", "ACS", numFmt(1)),
    statCol("adr", "ADR", numFmt(1)),
    statCol("kast", "KAST", (v) => (v === null ? "—" : `${formatDecimal(v, 1)}%`)),
    statCol("econ", "Econ", numFmt(1)),
    colHelper.accessor((row) => row.mpr?.value ?? null, {
      id: "mpr",
      header: "MPR",
      cell: (info) => <StatCell stat={info.row.original.mpr} format={(v) => formatDecimal(Number(v), 3)} />,
    }),
    colHelper.accessor((row) => row.glicko?.rating ?? null, {
      id: "glickoRating",
      header: "Glicko",
      cell: (info) => {
        const g = info.row.original.glicko;
        if (!g || !g.available || g.rating === null) return <span className="text-muted-foreground">—</span>;
        return (
          <span>
            {formatDecimal(g.rating, 0)}{" "}
            <span className="text-xs text-muted-foreground">±{formatDecimal(g.rd ?? 0, 0)}</span>
          </span>
        );
      },
    }),
  ];
}

export function StatsTable() {
  const [view, setView] = useState<View>("totals");
  const [statset, setStatset] = useState<Statset>("standard");
  const [minMaps, setMinMaps] = useState(50);
  const [sortBy, setSortBy] = useState("rating");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams({
      view,
      statset,
      minMaps: String(minMaps),
      sortBy,
      sortDir,
      pageSize: "100",
    });
    setLoading(true);
    fetch(`/api/stats?${params}`)
      .then((r) => r.json())
      .then((data) => {
        setRows(data.players ?? []);
        setTotal(data.pagination?.total ?? data.players?.length ?? null);
      })
      .finally(() => setLoading(false));
  }, [view, statset, minMaps, sortBy, sortDir]);

  // sortBy must be a column this statset actually shows — reset to a safe
  // default when switching statsets rather than sending a stale sortBy
  // the API would 400 on.
  useEffect(() => {
    if (statset === "multi_clutch" && !["maps", "twoK", "threeK", "fourK", "fiveK"].includes(sortBy)) {
      setSortBy("twoK");
    } else if (statset !== "multi_clutch" && sortBy === "twoK") {
      setSortBy("rating");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statset]);

  const columns = useMemo(() => buildColumns(statset), [statset]);
  const table = useReactTable({ data: rows, columns, getCoreRowModel: getCoreRowModel() });

  function onSort(columnId: string) {
    if (!["rank", "handle"].includes(columnId)) {
      if (sortBy === columnId) {
        setSortDir((d) => (d === "desc" ? "asc" : "desc"));
      } else {
        setSortBy(columnId);
        setSortDir("desc");
      }
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-6">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium uppercase text-muted-foreground">View</span>
          <div className="flex gap-1">
            {VIEWS.map((v) => (
              <Button
                key={v.value}
                size="sm"
                variant={view === v.value ? "default" : "outline"}
                onClick={() => setView(v.value)}
              >
                {v.label}
              </Button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium uppercase text-muted-foreground">Stats</span>
          <div className="flex gap-1">
            {STATSETS.map((s) => (
              <Button
                key={s.value}
                size="sm"
                variant={statset === s.value ? "default" : "outline"}
                onClick={() => setStatset(s.value)}
              >
                {s.label}
              </Button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium uppercase text-muted-foreground">Min maps</span>
          <Input
            type="number"
            min={0}
            value={minMaps}
            onChange={(e) => setMinMaps(Number(e.target.value) || 0)}
            className="w-20"
          />
        </div>
        {total !== null && (
          <span className="text-sm text-muted-foreground">{formatNumber(total)} players</span>
        )}
      </div>

      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>
                {hg.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    onClick={() => onSort(header.column.id)}
                    className={
                      !["rank", "handle"].includes(header.column.id)
                        ? "cursor-pointer select-none text-right"
                        : undefined
                    }
                  >
                    {flexRender(header.column.columnDef.header, header.getContext())}
                    {sortBy === header.column.id && (sortDir === "desc" ? " ▼" : " ▲")}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell
                    key={cell.id}
                    className={!["rank", "handle"].includes(cell.column.id) ? "text-right tabular-nums" : undefined}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {!loading && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={columns.length} className="py-8 text-center text-muted-foreground">
                  No players match these filters.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
