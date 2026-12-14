import { queryRoute } from "@/server/http";
import { getKillRecords, killRecordsSchema } from "@/server/queries/kill-records";

export const GET = queryRoute(killRecordsSchema, getKillRecords);
