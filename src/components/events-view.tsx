"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FilterRow, Pill } from "@/components/filter-pill";
import { REGIONS } from "@/components/record-filters";
import { formatDate, formatNumber } from "@/lib/format";
import type { EventIndexEntry } from "@/lib/queries/events";

export function EventsView({ events }: { events: EventIndexEntry[] }) {
  const [region, setRegion] = useState<string | null>(null);
  const filtered = region ? events.filter((e) => e.region === region) : events;

  return (
    <div className="space-y-6">
      <div className="rounded-md border p-4">
        <FilterRow label="Region">
          {REGIONS.map((r) => (
            <Pill key={r} active={region === r} onClick={() => setRegion(region === r ? null : r)}>
              {r}
            </Pill>
          ))}
        </FilterRow>
      </div>

      <p className="text-sm text-muted-foreground">{formatNumber(filtered.length)} events</p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((e) => (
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
