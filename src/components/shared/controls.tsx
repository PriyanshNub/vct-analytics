"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

// Building blocks for every filter bar: labels, rows and toggle buttons.

export function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Button size="sm" variant={active ? "default" : "outline"} onClick={onClick}>
      {children}
    </Button>
  );
}

/** One button per option, exactly one selected. */
export function ToggleGroup<T extends string>({
  options,
  value,
  onChange,
  size = "sm",
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  size?: "sm" | "default";
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <Button key={o.value} size={size} variant={value === o.value ? "default" : "outline"} onClick={() => onChange(o.value)}>
          {o.label}
        </Button>
      ))}
    </div>
  );
}

/** Pills where clicking the selected one again clears it. */
export function ClearablePills<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: readonly T[];
  value: T | null;
  onChange: (value: T | null) => void;
}) {
  return options.map((option) => (
    <Pill key={option} active={value === option} onClick={() => onChange(value === option ? null : option)}>
      {option}
    </Pill>
  ));
}

/** A label with its controls beside it, for stacked filter panels. */
export function FilterRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-16 shrink-0 text-xs font-semibold uppercase text-muted-foreground">{label}</span>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

/** Same, but only as wide as its label, for several controls on one line. */
export function InlineControl({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-semibold uppercase text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}
