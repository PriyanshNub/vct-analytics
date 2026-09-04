import { NextResponse } from "next/server";
import { handleApiRoute } from "@/lib/api-response";
import { getEventsIndex } from "@/lib/queries/events";

export async function GET() {
  return handleApiRoute(async () => {
    const events = await getEventsIndex();
    return NextResponse.json({ events });
  });
}
