"use client";

import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { COLLAPSE_MOTION } from "@/components/cases/motion";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

/**
 * One group of the Parties list (All parties, Witnesses, Office members) that
 * opens and closes, the way a Case File folder does on the same screen: label,
 * then the arrow, same motion (owner, Dec 17).
 *
 * The count stays on the heading, in Home's to-do group pill, so a closed group
 * still says what it holds. A closed group holding the person the pane shows
 * wears the selected row's fill, so the pane always points back at a row;
 * opened, the person's own row takes it over (owner, Dec 17). When the
 * selection moves into a group, the group opens; closing it by hand otherwise
 * sticks.
 */
export function ParticipantGroup({
  id,
  label,
  count,
  defaultOpen,
  holdsSelection,
  quietDefault,
  children,
}: {
  /** The heading's id; the list's `nav` is labelled by it. */
  id: string;
  label: string;
  count: number;
  defaultOpen: boolean;
  /** The person in the detail pane is in this group. */
  holdsSelection: boolean;
  /** The selection is the default first row, not a choice: marked on desktop only, as rows are. */
  quietDefault: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  /* Someone in this group was just opened: open it, so their row shows.
     Adjusted during render, not in an effect, so it never paints closed. */
  const [held, setHeld] = useState(holdsSelection);
  if (holdsSelection !== held) {
    setHeld(holdsSelection);
    if (holdsSelection) setOpen(true);
  }
  const marked = holdsSelection && !open;
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="flex min-w-0 flex-col gap-2">
      <CollapsibleTrigger
        className={cn(
          "group/participant-group -mx-2 flex min-h-10 w-[calc(100%+1rem)] items-center justify-between gap-2 rounded-lg px-2 text-left text-caption font-semibold text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:pointer-fine:min-h-8 md:landscape:min-h-8",
          marked
            ? quietDefault
              ? "lg:bg-accent-strong lg:text-foreground"
              : "bg-accent-strong text-foreground"
            : "hover:bg-surface-sunken",
        )}
      >
        <span className="flex items-center gap-2">
          <span id={id}>{label}</span>
          <span
            className={cn(
              "flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-muted-foreground tabular-nums",
              marked
                ? quietDefault
                  ? "bg-accent-strong lg:bg-card"
                  : "bg-card"
                : "bg-accent-strong",
            )}
          >
            {count}
          </span>
        </span>
        <ChevronDownIcon
          className="pointer-events-none size-4 shrink-0 group-aria-expanded/participant-group:hidden"
          aria-hidden
        />
        <ChevronUpIcon
          className="pointer-events-none hidden size-4 shrink-0 group-aria-expanded/participant-group:inline"
          aria-hidden
        />
      </CollapsibleTrigger>
      <CollapsibleContent className={COLLAPSE_MOTION}>{children}</CollapsibleContent>
    </Collapsible>
  );
}
