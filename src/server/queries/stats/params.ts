import { z } from "zod";
import { AGENT_ROLES, ROLES } from "@/lib/agent-roles";
import { paginationSchema, regionSchema, yearSchema } from "@/server/params";

const AGENTS = Object.keys(AGENT_ROLES) as [string, ...string[]];

export const statsSchema = paginationSchema.extend({
  view: z.enum(["totals", "per_map", "per_series", "per_round"]).default("totals"),
  statset: z.enum(["standard", "multi_clutch", "advanced"]).default("standard"),
  show: z.enum(["players", "teams"]).default("players"),
  side: z.enum(["both", "atk", "def"]).default("both"),
  minMaps: z.coerce.number().int().min(0).default(0),
  sortBy: z.string().default("glickoRating"),
  sortDir: z.enum(["asc", "desc"]).default("desc"),
  year: yearSchema,
  region: regionSchema,
  role: z.enum(ROLES).optional(),
  agent: z.enum(AGENTS).optional(),
  active: z.coerce.boolean().default(false),
});

export type StatsParams = z.infer<typeof statsSchema>;
