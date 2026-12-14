import { queryRoute } from "@/server/http";
import { getNetworkLeaderboard, networkSchema } from "@/server/queries/network";

export const GET = queryRoute(networkSchema, getNetworkLeaderboard);
