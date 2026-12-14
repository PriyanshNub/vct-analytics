import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/layout/theme-toggle";

const NAV_LINKS = [
  { href: "/players", label: "Players" },
  { href: "/teams", label: "Teams" },
  { href: "/rankings", label: "Rankings" },
  { href: "/stats", label: "Statistics" },
  { href: "/maps", label: "Maps" },
  { href: "/records", label: "Records" },
  { href: "/events", label: "Events" },
  { href: "/network", label: "Network" },
  { href: "/head-to-head", label: "Head-to-Head" },
  { href: "/nemesis", label: "Nemesis" },
];

export function SiteNav() {
  return (
    <header className="border-b bg-background sticky top-0 z-10">
      <div className="mx-auto flex max-w-7xl items-center gap-6 px-4 py-3">
        <Link href="/" className="flex items-baseline gap-2 font-bold tracking-tight">
          <span className="text-lg">VCT Analytics</span>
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
        </nav>
        <div className="ml-auto flex items-center">
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
