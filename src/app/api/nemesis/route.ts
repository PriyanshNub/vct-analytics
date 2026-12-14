import { queryRoute } from "@/server/http";
import { getNemesisRecords, nemesisSchema } from "@/server/queries/nemesis";

export const GET = queryRoute(nemesisSchema, getNemesisRecords);
