import type { Metadata } from "next";
import { getEventsIndex } from "@/lib/queries/events";
import { EventsView } from "@/components/events-view";
import { formatNumber } from "@/lib/format";

export const revalidate = 3600;

export const metadata: Metadata = { title: "Events" };

export default async function EventsPage() {
  const events = await getEventsIndex();

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Events</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Every tier 1 VCT tournament since 2021 — {formatNumber(events.length)} events.
        </p>
      </div>

      <EventsView events={events} />
    </div>
  );
}
