import { HomeView } from "@/components/home-view";

export default function Home() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">All-Time Legacy Tracker</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Career records across every tier 1 VCT pro match · 2021–present.
        </p>
      </div>
      <HomeView />
    </div>
  );
}
