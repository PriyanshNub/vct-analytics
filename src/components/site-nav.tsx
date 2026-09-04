import Link from "next/link";
import { Badge } from "@/components/ui/badge";

const NAV_LINKS = [
  { href: "/players", label: "Players" },
  { href: "/teams", label: "Teams" },
  { href: "/stats", label: "Statistics" },
  { href: "/maps", label: "Maps" },
  { href: "/records", label: "Records" },
  { href: "/events", label: "Events" },
  { href: "/network", label: "Network" },
];

const MORE_LINKS = [
  { href: "/head-to-head", label: "Head-to-Head" },
  { href: "/nemesis", label: "Nemesis" },
];

export function SiteNav() {
  return (
    <header className="border-b bg-background sticky top-0 z-10">
      <div className="mx-auto flex max-w-7xl items-center gap-6 px-4 py-3">
        <Link href="/" className="flex items-baseline gap-2 font-bold tracking-tight">
          <span>vct-analytics</span>
          <Badge variant="secondary" className="font-normal">
            2021–present
          </Badge>
        </Link>
        <nav className="flex items-center gap-1 text-sm">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-md px-3 py-1.5 font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              {link.label}
            </Link>
          ))}
          {/* Plain <details>/<summary> dropdown — no client JS needed for
              a menu this simple. */}
          <details className="group relative">
            <summary className="cursor-pointer list-none rounded-md px-3 py-1.5 font-medium text-muted-foreground marker:content-[''] hover:bg-accent hover:text-foreground">
              More ▾
            </summary>
            <div className="absolute left-0 z-20 mt-1 min-w-[160px] rounded-md border bg-popover py-1 shadow-md">
              {MORE_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="block px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  {link.label}
                </Link>
              ))}
            </div>
          </details>
        </nav>
      </div>
    </header>
  );
}
