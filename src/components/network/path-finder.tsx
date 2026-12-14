"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { buildUrl, useApi } from "@/hooks/use-api";
import { countryFlag } from "@/lib/format";

type Player = { id: number; handle: string; country: string | null };
type PathResult = { connected: boolean; hops?: number; path: Player[] };

/** "Connect two players": the shortest chain of teammates between them. */
export function PathFinder({ era }: { era: string }) {
  const [fromName, setFromName] = useState("");
  const [toName, setToName] = useState("");
  const [requestUrl, setRequestUrl] = useState<string | null>(null);
  const lookup = useApi<{ players: { id: number; handle: string }[] }>("/api/players/lookup");
  const players = lookup.data?.players ?? [];
  const { data: result, loading } = useApi<PathResult>(requestUrl);

  const findPlayer = (name: string) => players.find((p) => p.handle.toLowerCase() === name.trim().toLowerCase());
  const from = findPlayer(fromName);
  const to = findPlayer(toName);

  return (
    <div className="space-y-3 rounded-md border p-4">
      <h2 className="text-sm font-semibold uppercase text-muted-foreground">Connect two players</h2>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          list="network-players"
          placeholder="From..."
          value={fromName}
          onChange={(e) => setFromName(e.target.value)}
          className="max-w-xs"
        />
        <span>→</span>
        <Input
          list="network-players"
          placeholder="To..."
          value={toName}
          onChange={(e) => setToName(e.target.value)}
          className="max-w-xs"
        />
        <datalist id="network-players">
          {players.map((p) => (
            <option key={p.id} value={p.handle} />
          ))}
        </datalist>
        <Button
          disabled={!from || !to || loading}
          onClick={() => setRequestUrl(buildUrl("/api/network/path", { from: from?.id, to: to?.id, era }))}
        >
          {loading ? "Finding..." : "Connect"}
        </Button>
      </div>

      {result && !loading && (
        <div className="text-sm">
          {result.connected ? (
            <p>
              <span className="font-medium">{result.hops} hops:</span>{" "}
              {result.path.map((p) => `${countryFlag(p.country)} ${p.handle}`).join(" → ")}
            </p>
          ) : (
            <p className="text-muted-foreground">No connection found in this era.</p>
          )}
        </div>
      )}
    </div>
  );
}
