import { formatDate } from "@/lib/format";
import type { BracketMatch, BracketEdge } from "@/lib/bracket";

const CARD_HEIGHT = 64;
const CARD_GAP = 28;
const COLUMN_WIDTH = 210;
const COLUMN_GAP = 56;

type Column = { order: number; label: string; matches: BracketMatch[] };

/**
 * Deterministic bracket layout — no client JS, no DOM measurement. Each
 * column's matches are evenly spaced top-to-bottom by index. (A first
 * version tried the classic "center each match between its two feeders"
 * recursive tree layout, but this data's edges come from real team
 * progression rather than an assumed clean power-of-2 topology — lower-
 * bracket columns in particular don't always have exactly 2 feeders each,
 * and averaging produced overlapping cards. Uniform per-column spacing is
 * always correct and collision-free; the tradeoff is connector lines read
 * as clear elbow paths rather than a perfectly symmetric tree — a
 * deliberate simplicity-over-polish call, consistent with this project's
 * fallback-over-broken-fancy stance elsewhere.)
 */
export function BracketView({ columns, edges }: { columns: Column[]; edges: BracketEdge[] }) {
  const centerY = new Map<string, number>();
  const columnIndexOf = new Map<string, number>();

  columns.forEach((col, colIdx) => {
    col.matches.forEach((m, rowIdx) => {
      columnIndexOf.set(m.id, colIdx);
      centerY.set(m.id, rowIdx * (CARD_HEIGHT + CARD_GAP) + CARD_HEIGHT / 2);
    });
  });

  const maxHeight = Math.max(...[...centerY.values()].map((y) => y + CARD_HEIGHT / 2), CARD_HEIGHT);
  const totalWidth = columns.length * COLUMN_WIDTH + (columns.length - 1) * COLUMN_GAP;

  const paths = edges
    .filter((e) => centerY.has(e.from) && centerY.has(e.to))
    .map((e) => {
      const fromCol = columnIndexOf.get(e.from)!;
      const x1 = fromCol * (COLUMN_WIDTH + COLUMN_GAP) + COLUMN_WIDTH;
      const y1 = centerY.get(e.from)!;
      const toCol = columnIndexOf.get(e.to)!;
      const x2 = toCol * (COLUMN_WIDTH + COLUMN_GAP);
      const y2 = centerY.get(e.to)!;
      const midX = (x1 + x2) / 2;
      return `M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`;
    });

  // Labels sit above the grid in normal flow (LABEL_HEIGHT of padding),
  // rather than via a negative `top` offset — a negative offset was
  // getting clipped, because Tailwind's `overflow-x-auto` sets overflow-x
  // to a non-"visible" value, which per the CSS overflow spec forces the
  // *other* axis's computed overflow-y from "visible" to "auto" too, so
  // anything positioned above y:0 was silently cut off.
  const LABEL_HEIGHT = 28;

  return (
    <div className="overflow-x-auto pb-4">
      <div className="relative" style={{ width: totalWidth, height: maxHeight + LABEL_HEIGHT, paddingTop: LABEL_HEIGHT }}>
        <svg
          className="pointer-events-none absolute inset-x-0"
          width={totalWidth}
          height={maxHeight}
          style={{ overflow: "visible", top: LABEL_HEIGHT }}
        >
          {paths.map((d, i) => (
            <path key={i} d={d} fill="none" stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeWidth={2} />
          ))}
        </svg>
        {columns.map((col, colIdx) => (
          <div
            key={col.order}
            className="absolute top-0 text-center text-xs font-semibold uppercase text-muted-foreground"
            style={{ left: colIdx * (COLUMN_WIDTH + COLUMN_GAP), width: COLUMN_WIDTH }}
          >
            {col.label}
          </div>
        ))}
        {columns.map((col, colIdx) =>
          col.matches.map((m) => (
            <MatchCard
              key={m.id}
              match={m}
              left={colIdx * (COLUMN_WIDTH + COLUMN_GAP)}
              top={LABEL_HEIGHT + centerY.get(m.id)! - CARD_HEIGHT / 2}
            />
          )),
        )}
      </div>
    </div>
  );
}

function MatchCard({ match, left, top }: { match: BracketMatch; left: number; top: number }) {
  const team0Won = match.score0 !== null && match.score1 !== null && match.score0 > match.score1;
  const team1Won = match.score0 !== null && match.score1 !== null && match.score1 > match.score0;

  return (
    <div
      className="absolute flex flex-col overflow-hidden rounded-md border bg-card text-xs shadow-sm"
      style={{ left, top, width: COLUMN_WIDTH, height: CARD_HEIGHT }}
    >
      <div className={`flex flex-1 items-center justify-between px-2 ${team0Won ? "bg-primary/10 font-semibold" : ""}`}>
        <span className="truncate">{match.team0Name ?? "TBD"}</span>
        <span className="tabular-nums">{match.score0 ?? ""}</span>
      </div>
      <div className={`flex flex-1 items-center justify-between border-t px-2 ${team1Won ? "bg-primary/10 font-semibold" : ""}`}>
        <span className="truncate">{match.team1Name ?? "TBD"}</span>
        <span className="tabular-nums">{match.score1 ?? ""}</span>
      </div>
      {match.utcTimestamp && (
        <span className="absolute -bottom-4 left-0 text-[10px] text-muted-foreground">
          {formatDate(match.utcTimestamp)}
        </span>
      )}
    </div>
  );
}
