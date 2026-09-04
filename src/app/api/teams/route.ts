import { NextRequest, NextResponse } from "next/server";
import { handleApiRoute } from "@/lib/api-response";
import { paginationSchema, letterSchema, parseParams } from "@/lib/validation";
import { getTeamsIndex } from "@/lib/queries/teams";

const querySchema = paginationSchema.extend({ letter: letterSchema });

export async function GET(req: NextRequest) {
  return handleApiRoute(async () => {
    const { page, pageSize, letter } = parseParams(querySchema, req.nextUrl.searchParams);
    const { teams, total } = await getTeamsIndex({ letter, page, pageSize });
    return NextResponse.json({ teams, pagination: { page, pageSize, total } });
  });
}
