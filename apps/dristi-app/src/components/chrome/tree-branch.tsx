import { cn } from "@/lib/utils";

/**
 * The branch lines of a two-level list: a stem down from the parent, and a
 * rounded elbow into each child, with the line running on to the next child
 * unless this one is the last. That onward line runs the child's full height,
 * so the elbow's curve branches off a trunk that never breaks; started at the
 * elbow's foot it left a hole where the curve bends away (owner, Dec 2). First drawn for the advocate home's court and
 * hearing filters (owner); shared so the Case File index draws the same line.
 *
 * Decoration only: hidden from assistive tech, and never takes a pointer. The
 * parent and child rows must be `relative`; the lines sit at their edges.
 * Vertical metrics come in as classes because a row's first line sits at a
 * different height on the desk layout and under a finger.
 */

/** In a parent row: the line from under the parent's marker to the row's foot. */
export function BranchStem({
  x,
  top,
  className,
}: {
  /** The line's x within the row, in px: the centre of the parent's marker. */
  x: number;
  /** Where the line starts, as a CSS length. Or set it with `className`. */
  top?: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      style={{ left: x, top }}
      className={cn("pointer-events-none absolute bottom-0 border-l border-border", className)}
    />
  );
}

/** In a child row: the elbow into its marker, and the line on to the next child. */
export function BranchElbow({
  x,
  reach,
  last,
  elbowClassName = "h-1/2",
  onwardClassName = "top-0",
}: {
  /** The stem's x, in px, so the elbow leaves the same line. */
  x: number;
  /** Where the elbow ends, as a CSS length: just short of the child's marker. */
  reach: string;
  last: boolean;
  /** The elbow's height: down to the middle of the child's first line. */
  elbowClassName?: string;
  /** Where the onward line starts: the row's top, so the trunk runs unbroken. */
  onwardClassName?: string;
}) {
  return (
    <>
      <span
        aria-hidden="true"
        style={{ left: x, width: `calc(${reach} - ${x}px)` }}
        className={cn(
          "pointer-events-none absolute top-0 rounded-bl-md border-b border-l border-border",
          elbowClassName,
        )}
      />
      {last ? null : (
        <span
          aria-hidden="true"
          style={{ left: x }}
          className={cn(
            "pointer-events-none absolute bottom-0 border-l border-border",
            onwardClassName,
          )}
        />
      )}
    </>
  );
}
