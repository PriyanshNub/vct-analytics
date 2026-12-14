import { queryRoute } from "@/server/http";
import { letterSchema, paginationSchema } from "@/server/params";
import { getPlayersIndex } from "@/server/queries/players";

const schema = paginationSchema.extend({ letter: letterSchema });

export const GET = queryRoute(schema, async ({ letter, page, pageSize }) => {
  const { players, total } = await getPlayersIndex({ letter, page, pageSize });
  return { players, pagination: { page, pageSize, total } };
});
