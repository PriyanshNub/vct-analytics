import type { Metadata } from "next";
import { NemesisView } from "@/components/nemesis-view";

export const metadata: Metadata = { title: "Nemesis" };

export default function NemesisPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Nemesis</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Players who raise their game against one particular team — where someone&apos;s per-map rating
          jumps well above their normal level. A player&apos;s nemesis is the team they feast on.
        </p>
      </div>
      <NemesisView />
    </div>
  );
}
