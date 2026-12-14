import { queryRoute } from "@/server/http";
import { letterSchema, paginationSchema } from "@/server/params";
import { getTeamsIndex } from "@/server/queries/teams";

const schema = paginationSchema.extend({ letter: letterSchema });

export const GET = queryRoute(schema, async ({ letter, page, pageSize }) => {
  const { teams, total } = await getTeamsIndex({ letter, page, pageSize });
  return { teams, pagination: { page, pageSize, total } };
});
