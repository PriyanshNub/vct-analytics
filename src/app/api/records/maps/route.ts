import { queryRoute } from "@/server/http";
import { getMapRecords, mapRecordsSchema } from "@/server/queries/map-records";

export const GET = queryRoute(mapRecordsSchema, getMapRecords);
