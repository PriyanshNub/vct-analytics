import { queryRoute } from "@/server/http";
import { getTeammatePath, pathSchema } from "@/server/queries/network";

export const GET = queryRoute(pathSchema, getTeammatePath);
