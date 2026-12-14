export function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}

export function formatDecimal(n: number, digits = 2): string {
  return n.toFixed(digits);
}

/** For KAST/HS%, which the source already stores as 0-100. */
export function formatSourcePercent(value: number): string {
  return `${value.toFixed(1)}%`;
}

/** Formats a 0-1 fraction as a percentage (e.g. 0.427 -> "42.7%"). For
 *  values already on a 0-100 scale use formatSourcePercent. */
export function formatPercent(fraction: number, digits = 1): string {
  return `${(fraction * 100).toFixed(digits)}%`;
}

export function formatDate(d: Date | string | null): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toISOString().slice(0, 10);
}

/** ISO 3166-1 alpha-2 country code -> flag emoji. Source data uses
 *  lowercase 2-letter codes (e.g. "us", "kr"); a handful of non-ISO
 *  values (e.g. "eu" for pan-European rosters) render as-is with no flag
 *  rather than crashing on an invalid code point. */
export function countryFlag(code: string | null): string {
  if (!code || code.length !== 2) return "";
  const upper = code.toUpperCase();
  const codePoints = [...upper].map((c) => 127397 + c.charCodeAt(0));
  // Guard against non-letter codes (e.g. "eu") producing garbage glyphs.
  if (!/^[A-Z]{2}$/.test(upper)) return "";
  return String.fromCodePoint(...codePoints);
}
