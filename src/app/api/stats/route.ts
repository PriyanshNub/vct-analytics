import { queryRoute } from "@/server/http";
import { getStats, statsSchema } from "@/server/queries/stats";

export const GET = queryRoute(statsSchema, getStats);
