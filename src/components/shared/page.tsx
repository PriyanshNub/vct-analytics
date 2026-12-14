import type { ReactNode } from "react";

/** Standard page width and spacing, with an optional title block. */
export function Page({ title, description, children }: { title?: string; description?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8">
      {title && (
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
      )}
      {children}
    </div>
  );
}

/** The grey bar above a table. */
export function SectionHeader({ title, aside }: { title: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-center justify-between rounded-t-md bg-muted px-3 py-1.5">
      <span className="text-sm font-bold uppercase">{title}</span>
      {aside && <span className="text-xs text-muted-foreground">{aside}</span>}
    </div>
  );
}
