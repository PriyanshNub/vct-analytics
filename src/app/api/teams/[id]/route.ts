import { detailRoute } from "@/server/http";
import { getTeamProfile } from "@/server/queries/team-profile";

export const GET = detailRoute("Team", getTeamProfile);
