import Link from "next/link";
import { countryFlag } from "@/lib/format";
import { cn } from "@/lib/utils";

/** A flag + name link to a player or team profile. */
export function EntityLink({
  kind,
  id,
  name,
  country,
  className,
}: {
  kind: "players" | "teams";
  id: number;
  name: string | null;
  country?: string | null;
  className?: string;
}) {
  return (
    <Link href={`/${kind}/${id}`} className={cn("text-primary hover:underline", className)}>
      {countryFlag(country ?? null)} {name}
    </Link>
  );
}
