"use client";

import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { COLLAPSE_MOTION } from "@/components/cases/motion";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

/**
 * One group of the Parties list (All parties, Witnesses, Office members) that
 * opens and closes, the way a Case File folder does on the same screen: label,
 * then the arrow, same motion (owner, Dec 17).
 *
 * The count stays on the heading, so a closed group still says what it holds.
 * Opening someone from a closed group opens it: the parent keys this on
 * whether the selection is inside, so the group remounts open rather than
 * hiding the row the pane is showing.
 */
export function ParticipantGroup({
  id,
  label,
  count,
  defaultOpen,
  children,
}: {
  /** The heading's id; the list's `nav` is labelled by it. */
  id: string;
  label: string;
  count: number;
  defaultOpen: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="flex min-w-0 flex-col gap-2">
      <CollapsibleTrigger className="group/participant-group -mx-2 flex min-h-10 w-[calc(100%+1rem)] items-center justify-between gap-2 rounded-lg px-2 text-left text-caption font-semibold text-muted-foreground outline-none hover:bg-surface-sunken focus-visible:ring-3 focus-visible:ring-ring/50 md:pointer-fine:min-h-8 md:landscape:min-h-8">
        <span id={id}>
          {label} <span className="tabular-nums">· {count}</span>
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
