import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getEventDetail } from "@/lib/queries/events";
import { BracketView } from "@/components/bracket-view";
import { StageMatchList } from "@/components/stage-match-list";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate, formatNumber } from "@/lib/format";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id)) return {};
  const event = await getEventDetail(id);
  return { title: event ? event.name : "Event" };
}

export default async function EventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id)) notFound();

  const event = await getEventDetail(id);
  if (!event) notFound();

  const defaultStage = event.stages[event.stages.length - 1]?.name; // most recent stage (e.g. Playoffs) first

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">{event.name}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatDate(event.startDate)} – {formatDate(event.endDate)} · {event.participatingTeams.length} teams
            </p>
          </div>
          <Badge variant="secondary">{event.region}</Badge>
        </CardContent>
      </Card>

      {event.stages.length > 0 && (
        <Tabs defaultValue={defaultStage}>
          <TabsList>
            {event.stages.map((s) => (
              <TabsTrigger key={s.name} value={s.name}>
                {s.name}
              </TabsTrigger>
            ))}
          </TabsList>
          {event.stages.map((s) => (
            <TabsContent key={s.name} value={s.name} className="pt-4">
              {s.isBracket && s.columns && s.edges ? (
                <BracketView columns={s.columns} edges={s.edges} />
              ) : (
                <StageMatchList matches={s.matches} />
              )}
            </TabsContent>
          ))}
        </Tabs>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Participating teams ({formatNumber(event.participatingTeams.length)})</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
            {event.participatingTeams.map((t) => (
              <div key={t.id} className="rounded-md border px-3 py-2 text-sm">
                {t.name}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
