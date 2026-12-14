import type { Metadata } from "next";
import { getEventsIndex } from "@/server/queries/events";
import { EventsView } from "@/components/events/events-view";
import { formatNumber } from "@/lib/format";
import { Page } from "@/components/shared/page";

export const revalidate = 3600;

export const metadata: Metadata = { title: "Events" };

export default async function EventsPage() {
  const events = await getEventsIndex();

  return (
    <Page
      title="Events"
      description={<>Every tier 1 VCT tournament since 2021 — {formatNumber(events.length)} events.</>}
    >
      <EventsView events={events} />
    </Page>
  );
}
