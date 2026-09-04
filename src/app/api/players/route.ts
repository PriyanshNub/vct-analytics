import { NextRequest, NextResponse } from "next/server";
import { handleApiRoute } from "@/lib/api-response";
import { paginationSchema, letterSchema, parseParams } from "@/lib/validation";
import { getPlayersIndex } from "@/lib/queries/players";

const querySchema = paginationSchema.extend({ letter: letterSchema });

export async function GET(req: NextRequest) {
  return handleApiRoute(async () => {
    const { page, pageSize, letter } = parseParams(querySchema, req.nextUrl.searchParams);
    const { players, total } = await getPlayersIndex({ letter, page, pageSize });
    return NextResponse.json({ players, pagination: { page, pageSize, total } });
  });
}
