import { NextRequest, NextResponse } from "next/server";
import { handleApiRoute, NotFoundError } from "@/lib/api-response";
import { getTeamProfile } from "@/lib/queries/team-profile";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApiRoute(async () => {
    const { id: idParam } = await params;
    const id = Number(idParam);
    if (!Number.isInteger(id)) throw new NotFoundError(`Invalid team id "${idParam}"`);

    const profile = await getTeamProfile(id);
    if (!profile) throw new NotFoundError(`Team ${id} not found`);

    return NextResponse.json(profile);
  });
}
