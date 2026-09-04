import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function Home() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-8 dark:bg-black">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>vct-analytics</CardTitle>
            <Badge variant="secondary">scaffold</Badge>
          </div>
          <CardDescription>
            VCT esports stats, leaderboards, and records — with a two-layer
            Match Performance Rating + Glicko-2 career skill rating.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Next.js + shadcn/ui + Tailwind + Prisma/Postgres scaffold is wired
          up. No real features yet.
        </CardContent>
      </Card>
    </div>
  );
}
