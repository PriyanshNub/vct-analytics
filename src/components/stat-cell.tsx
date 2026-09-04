import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

type Gated = { value: number | string | null; available: boolean; mapsCounted?: number; mapsTotal?: number };

/**
 * Renders a gated stat ({value, available[, mapsCounted, mapsTotal]}) per
 * the contract in PLANNING.md §4 / API.md: "—" when unavailable, never a
 * fabricated 0. When coverage is partial (available but mapsCounted <
 * mapsTotal), a tooltip explains the real sample size rather than letting
 * the number silently imply full coverage.
 */
export function StatCell({
  stat,
  format = (v) => String(v),
  className,
}: {
  stat: Gated | null | undefined;
  format?: (value: number | string) => string;
  className?: string;
}) {
  if (!stat || !stat.available || stat.value === null) {
    return <span className={`text-muted-foreground ${className ?? ""}`}>—</span>;
  }

  const text = format(stat.value);
  const partial =
    stat.mapsCounted !== undefined && stat.mapsTotal !== undefined && stat.mapsCounted < stat.mapsTotal;

  if (!partial) {
    return <span className={className}>{text}</span>;
  }

  return (
    <Tooltip>
      <TooltipTrigger
        className={`underline decoration-dotted decoration-muted-foreground/50 ${className ?? ""}`}
      >
        {text}
      </TooltipTrigger>
      <TooltipContent>
        Based on {stat.mapsCounted} of {stat.mapsTotal} maps with performance data
      </TooltipContent>
    </Tooltip>
  );
}
