import { queryRoute } from "@/server/http";
import { getHeadToHead, headToHeadSchema } from "@/server/queries/head-to-head";

export const GET = queryRoute(headToHeadSchema, getHeadToHead);
