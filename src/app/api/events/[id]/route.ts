import { NextRequest, NextResponse } from "next/server";
import { handleApiRoute, NotFoundError } from "@/lib/api-response";
import { getEventDetail } from "@/lib/queries/events";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApiRoute(async () => {
    const { id: idParam } = await params;
    const id = Number(idParam);
    if (!Number.isInteger(id)) throw new NotFoundError(`Invalid event id "${idParam}"`);

    const event = await getEventDetail(id);
    if (!event) throw new NotFoundError(`Event ${id} not found`);

    return NextResponse.json(event);
  });
}
