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
import { FilterRow, Pill } from "@/components/filter-pill";
import { YEARS, REGIONS } from "@/components/record-filters";
import { StatCell } from "@/components/stat-cell";
import { AGENT_ROLES } from "@/lib/agent-roles";
import { formatDecimal, formatNumber, countryFlag } from "@/lib/format";

type Gated = { value: number | null; available: boolean; mapsCounted?: number; mapsTotal?: number };
type View = "totals" | "per_map" | "per_series" | "per_round";
type Statset = "standard" | "multi_clutch" | "advanced";
type Show = "players" | "teams";
type Side = "both" | "atk" | "def";
type Role = "Duelist" | "Initiator" | "Controller" | "Sentinel";

const ROLES: Role[] = ["Duelist", "Initiator", "Controller", "Sentinel"];
const AGENTS = Object.keys(AGENT_ROLES).sort();
const SIDES: { value: Side; label: string }[] = [
  { value: "both", label: "Both" },
  { value: "atk", label: "Attack" },
  { value: "def", label: "Defense" },
];

const PAGE_SIZE = 100;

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
function buildColumns(statset: Statset, show: Show, rankOffset: number): ColumnDef<Row, any>[] {
  const base = [
    colHelper.display({
      id: "rank",
      header: "#",
      cell: (info) => rankOffset + info.row.index + 1,
    }),
    colHelper.accessor("handle", {
      header: show === "teams" ? "Team" : "Player",
      cell: (info) => (
        <Link
          href={show === "teams" ? `/teams/${info.row.original.id}` : `/players/${info.row.original.id}`}
          className="font-medium text-primary hover:underline"
        >
          {show === "players" && `${countryFlag(info.row.original.country)} `}
          {info.getValue()}
        </Link>
      ),
    }),
    // Glicko-2 — this project's own two-layer rating system (the headline
    // stat, not the source site's per-map `rating` column) — sits right
    // next to the name in every statset, not tucked away in Advanced only.
    // Player-only (no team-level Glicko concept), so omitted in Teams mode.
    ...(show === "players"
      ? [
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
        ]
      : []),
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

  // advanced — MPR labeled distinctly, never confused with the source
  // `rating` column. Glicko now lives up in `base`, next to the name.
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
  ];
}

export function StatsTable() {
  const [view, setView] = useState<View>("totals");
  const [statset, setStatset] = useState<Statset>("standard");
  const [show, setShow] = useState<Show>("players");
  const [minMaps, setMinMaps] = useState(50);
  const [sortBy, setSortBy] = useState("glickoRating");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [active, setActive] = useState(false);
  const [year, setYear] = useState<number | null>(null);
  const [region, setRegion] = useState<string | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [agent, setAgent] = useState<string | null>(null);
  const [side, setSide] = useState<Side>("both");
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams({
      view,
      statset,
      show,
      minMaps: String(minMaps),
      sortBy,
      sortDir,
      side,
      page: String(page),
      pageSize: String(PAGE_SIZE),
    });
    if (active) params.set("active", "true");
    if (year) params.set("year", String(year));
    if (region) params.set("region", region);
    if (role) params.set("role", role);
    if (agent) params.set("agent", agent);
    setLoading(true);
    fetch(`/api/stats?${params}`)
      .then((r) => r.json())
      .then((data) => {
        setRows(data.players ?? []);
        setTotal(data.pagination?.total ?? data.players?.length ?? null);
      })
      .finally(() => setLoading(false));
  }, [view, statset, show, minMaps, sortBy, sortDir, active, year, region, role, agent, side, page]);

  // Any filter change invalidates the current page — jump back to page 1
  // rather than risk landing past the end of a now-smaller result set.
  useEffect(() => {
    setPage(1);
  }, [view, statset, show, minMaps, sortBy, sortDir, active, year, region, role, agent, side]);

  // sortBy must be a column this statset/show combo actually shows — reset
  // to a safe default when switching rather than sending a stale sortBy the
  // API would 400 on.
  useEffect(() => {
    if (statset === "multi_clutch" && !["maps", "twoK", "threeK", "fourK", "fiveK", "glickoRating"].includes(sortBy)) {
      setSortBy("twoK");
    } else if (statset !== "multi_clutch" && sortBy === "twoK") {
      setSortBy("glickoRating");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statset]);

  useEffect(() => {
    if (show === "teams" && sortBy === "glickoRating") setSortBy("rating");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);

  const columns = useMemo(() => buildColumns(statset, show, (page - 1) * PAGE_SIZE), [statset, show, page]);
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
          <span className="text-sm text-muted-foreground">
            {formatNumber(total)} {show}
          </span>
        )}
        <Button size="sm" variant="outline" className="ml-auto" onClick={() => setFiltersOpen((o) => !o)}>
          {filtersOpen ? "Hide filters" : "Show filters"}
        </Button>
      </div>

      {filtersOpen && (
        <div className="space-y-3 rounded-md border p-4">
          <FilterRow label="Show">
            <Pill active={show === "players"} onClick={() => setShow("players")}>
              Players
            </Pill>
            <Pill active={show === "teams"} onClick={() => setShow("teams")}>
              Teams
            </Pill>
            <span className="mx-2 h-4 w-px bg-border" />
            <Pill active={active} onClick={() => setActive((a) => !a)}>
              Active (last 12 mo)
            </Pill>
          </FilterRow>
          <FilterRow label="Season">
            {YEARS.map((y) => (
              <Pill key={y} active={year === y} onClick={() => setYear(year === y ? null : y)}>
                {y}
              </Pill>
            ))}
          </FilterRow>
          <FilterRow label="Region">
            {REGIONS.map((r) => (
              <Pill key={r} active={region === r} onClick={() => setRegion(region === r ? null : r)}>
                {r}
              </Pill>
            ))}
          </FilterRow>
          <FilterRow label="Role">
            {ROLES.map((r) => (
              <Pill key={r} active={role === r} onClick={() => setRole(role === r ? null : r)}>
                {r}
              </Pill>
            ))}
          </FilterRow>
          <FilterRow label="Agent">
            <select
              value={agent ?? ""}
              onChange={(e) => setAgent(e.target.value || null)}
              className="h-8 rounded-md border bg-background px-2 text-sm capitalize"
            >
              <option value="">All agents</option>
              {AGENTS.map((a) => (
                <option key={a} value={a} className="capitalize">
                  {a}
                </option>
              ))}
            </select>
          </FilterRow>
          <FilterRow label="Side">
            {SIDES.map((s) => (
              <Pill key={s.value} active={side === s.value} onClick={() => setSide(s.value)}>
                {s.label}
              </Pill>
            ))}
          </FilterRow>
        </div>
      )}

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

      {total !== null && total > PAGE_SIZE && (
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">
            {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {formatNumber(total)}
          </span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page * PAGE_SIZE >= total}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
