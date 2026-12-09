/**
 * The complaint signed by hand, drawn: a page whose text is placeholder bars and whose foot
 * carries a signature on each line. The same language as bulk filing's pictures
 * (`components/bulk/check-art.tsx` on the design branch): hairline paper on a tinted panel,
 * nothing to read. It says "paper, signed" before a word is read, so it stays small and
 * carries no meaning the text does not (owner, 2026-12-09: "don't go overboard").
 */

/** One hand signature on its line. */
function SignatureLine({ path }: { path: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      <svg viewBox="0 0 48 14" className="h-3.5 w-12 text-foreground" fill="none">
        <path
          d={path}
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="h-px w-full bg-border" />
    </span>
  );
}

export function SignedCopyArt() {
  return (
    <span aria-hidden className="flex justify-center rounded-xl bg-brand-muted px-6 pt-4">
      <span className="flex w-full max-w-44 flex-col gap-2 rounded-t-lg border border-b-0 border-hairline bg-card px-4 pt-4 pb-3 shadow-raised">
        <span className="h-2 w-1/2 rounded-full bg-muted-foreground/35" />
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1/4 rounded-full bg-track" />
          <span className="text-caption leading-none text-muted-foreground">vs</span>
          <span className="h-1.5 w-1/4 rounded-full bg-track" />
        </span>
        <span className="mt-1 flex flex-col gap-2">
          <span className="h-1.5 w-full rounded-full bg-track" />
          <span className="h-1.5 w-3/4 rounded-full bg-track" />
        </span>
        <span className="mt-1 flex gap-4">
          <SignatureLine path="M2 10c3-6 5-8 6-5s-1 6 2 4 4-7 6-6-1 6 2 5 5-4 7-3 3 2 6 0 6-3 9-2" />
          <SignatureLine path="M2 9c2-4 4-6 5-3s0 5 3 3 2-5 5-4 0 4 3 4 4-3 6-2 2 1 5-1 7-2 11-1" />
        </span>
      </span>
    </span>
  );
}
