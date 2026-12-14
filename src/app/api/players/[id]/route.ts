import { detailRoute } from "@/server/http";
import { getPlayerProfile } from "@/server/queries/player-profile";

export const GET = detailRoute("Player", getPlayerProfile);
