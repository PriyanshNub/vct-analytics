import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BracketView } from "@/components/events/bracket-view";
import { StageMatchList } from "@/components/events/stage-match-list";
import { CardSection } from "@/components/shared/card-section";
import { Page } from "@/components/shared/page";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate, formatNumber } from "@/lib/format";
import { parseId } from "@/server/params";
import { getEventDetail } from "@/server/queries/events";

type Props = { params: Promise<{ id: string }> };

async function loadEvent({ params }: Props) {
  const id = parseId((await params).id);
  return id === null ? null : getEventDetail(id);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: (await loadEvent(props))?.name ?? "Event" };
}

export default async function EventDetailPage(props: Props) {
  const event = await loadEvent(props);
  if (!event) notFound();

  const defaultStage = event.stages[event.stages.length - 1]?.name; // most recent stage (e.g. Playoffs) first

  return (
    <Page>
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

      <CardSection title={`Participating teams (${formatNumber(event.participatingTeams.length)})`}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
          {event.participatingTeams.map((t) => (
            <div key={t.id} className="rounded-md border px-3 py-2 text-sm">
              {t.name}
            </div>
          ))}
        </div>
      </CardSection>
    </Page>
  );
}
