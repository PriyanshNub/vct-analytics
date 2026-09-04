import { NextRequest, NextResponse } from "next/server";
import { handleApiRoute, NotFoundError } from "@/lib/api-response";
import { getPlayerProfile } from "@/lib/queries/player-profile";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApiRoute(async () => {
    const { id: idParam } = await params;
    const id = Number(idParam);
    if (!Number.isInteger(id)) throw new NotFoundError(`Invalid player id "${idParam}"`);

    const profile = await getPlayerProfile(id);
    if (!profile) throw new NotFoundError(`Player ${id} not found`);

    return NextResponse.json(profile);
  });
}
