"use client";

import { useState } from "react";
import { AzJumpNav, LETTERS } from "@/components/shared/az-jump-nav";
import { DataTable, type Column } from "@/components/shared/data-table";
import { SectionHeader } from "@/components/shared/page";
import { Input } from "@/components/ui/input";
import { groupBy } from "@/lib/group-by";
import { formatNumber } from "@/lib/format";

function letterOf(name: string): string {
  const first = name[0]?.toUpperCase() ?? "#";
  return /[A-Z]/.test(first) ? first : "#";
}

/** A searchable list grouped A-Z, shared by /players and /teams. The whole
 *  list is already on the client, so search needs no request. */
export function AlphabeticalIndex<T extends { id: number }>({
  items,
  total,
  noun,
  nameOf,
  columns,
}: {
  items: T[];
  total: number;
  noun: "players" | "teams";
  nameOf: (item: T) => string;
  columns: Column<T>[];
}) {
  const [search, setSearch] = useState("");
  const needle = search.trim().toLowerCase();
  const filtered = needle ? items.filter((item) => nameOf(item).toLowerCase().includes(needle)) : items;
  const sections = groupBy(filtered, (item) => letterOf(nameOf(item)));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <Input
          placeholder={`Search ${noun}...`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
        {search && (
          <span className="text-sm text-muted-foreground">
            {formatNumber(filtered.length)} of {formatNumber(total)} {noun}
          </span>
        )}
      </div>

      {!search && <AzJumpNav availableLetters={new Set(sections.keys())} />}

      {LETTERS.map((letter) => {
        const rows = sections.get(letter);
        if (!rows) return null;
        return (
          <section key={letter} id={search ? undefined : letter} className="scroll-mt-20">
            <SectionHeader title={letter} />
            <DataTable columns={columns} rows={rows} rowKey={(item) => item.id} />
          </section>
        );
      })}

      {search && filtered.length === 0 && (
        <p className="py-8 text-center text-sm text-muted-foreground">
          No {noun} match &quot;{search}&quot;.
        </p>
      )}
    </div>
  );
}
