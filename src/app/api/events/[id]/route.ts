import { detailRoute } from "@/server/http";
import { getEventDetail } from "@/server/queries/events";

export const GET = detailRoute("Event", getEventDetail);
