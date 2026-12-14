import { z } from "zod";
import { queryRoute } from "@/server/http";
import { getEventsIndex } from "@/server/queries/events";

export const GET = queryRoute(z.object({}), async () => ({ events: await getEventsIndex() }));
