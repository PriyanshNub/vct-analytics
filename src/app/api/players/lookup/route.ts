import { z } from "zod";
import { queryRoute } from "@/server/http";
import { getPlayerLookup } from "@/server/queries/players";

/** Every player's { id, handle }, for autocomplete. Separate from
 *  /api/players, whose 200-row page cap is right there and wrong here. */
export const GET = queryRoute(z.object({}), async () => ({ players: await getPlayerLookup() }));
