import type { Metadata } from "next";
import Link from "next/link";
import { getEventsIndex } from "@/lib/queries/events";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatNumber } from "@/lib/format";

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

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {events.map((e) => (
          <Link key={e.id} href={`/events/${e.id}`}>
            <Card className="h-full transition-colors hover:bg-muted/50">
              <CardContent className="flex h-full flex-col gap-2 pt-6">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold leading-tight">{e.name}</h2>
                  <Badge variant="secondary" className="shrink-0">
                    {e.region}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  {formatDate(e.startDate)} – {formatDate(e.endDate)}
                </p>
                <p className="mt-auto text-sm text-muted-foreground">
                  {e.teams} teams · {e.matches} matches
                </p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
