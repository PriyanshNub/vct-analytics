import type { StatsParams } from "./params";
import { queryStats } from "./sql";
import { toStatLine } from "./to-response";

export { statsSchema, type StatsParams } from "./params";
export type { StatLine } from "./to-response";

/** The /stats table: validate -> one SQL query -> shape the rows. */
export async function getStats(params: StatsParams) {
  const rows = await queryStats(params);
  const { view, statset, show, page, pageSize } = params;

  return {
    players: rows.map((row) => toStatLine(row, params)),
    view,
    statset,
    show,
    pagination: { page, pageSize, total: Number(rows[0]?.totalCount ?? 0) },
  };
}
