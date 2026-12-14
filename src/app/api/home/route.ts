import { queryRoute } from "@/server/http";
import { getCareerLeaderboards, careerLeaderboardsSchema } from "@/server/queries/career-leaderboards";

export const GET = queryRoute(careerLeaderboardsSchema, getCareerLeaderboards);
