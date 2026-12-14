export const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "#"];

/**
 * A-Z + '#' jump nav, reused by /players and /teams. Matches the
 * reference site's actual pattern: the whole alphabetized list loads on
 * one page, grouped into lettered sections (`id={letter}`), and this nav
 * is pure anchor-scroll — no page reload, no client JS needed.
 * `availableLetters` dims letters with no rows rather than linking to a
 * dead anchor.
 */
export function AzJumpNav({ availableLetters }: { availableLetters: Set<string> }) {
  return (
    <nav className="flex flex-wrap gap-1.5">
      {LETTERS.map((letter) => {
        const has = availableLetters.has(letter);
        return has ? (
          <a
            key={letter}
            href={`#${letter}`}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-input bg-background text-sm font-medium hover:bg-accent"
          >
            {letter}
          </a>
        ) : (
          <span
            key={letter}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-input/50 text-sm font-medium text-muted-foreground/40"
          >
            {letter}
          </span>
        );
      })}
    </nav>
  );
}
