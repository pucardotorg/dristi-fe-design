"use client";

import * as React from "react";

import { ArrowRightIcon, ListChecksIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/**
 * What is left on a step ("8 fields left", "1 of 6 required"), floating at the bottom
 * corner of the form, above the footer, so it stays in view however far the screen is
 * scrolled, and the footer keeps only Back, the save state and the way on (owner,
 * 2026-12-03). It is the way to what it counts: pressed, it goes to the first thing left.
 * It floats over white cards and the warm canvas alike, lifted by the card's small raised
 * shadow.
 *
 * It is a way on, so it wears the action colour, a list icon before and an arrow after
 * (owner, 2026-12-03: in the neutral ink it read as a status beside "Saved" and drew no
 * one in). Still one weight: the icon and arrow are the words' colour, so the chip reads
 * as one thing, not an icon, a number and words.
 */
export function CountPill({
  children,
  onClick,
  className,
}: {
  children: React.ReactNode;
  onClick: () => void;
  className?: string;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      className={cn(
        "h-10 gap-2 rounded-full border-primary/30 bg-card pr-3 pl-3.5 text-body-compact font-medium text-primary shadow-raised tabular-nums hover:border-primary/50 hover:bg-accent hover:text-primary dark:bg-surface-raised",
        className,
      )}
    >
      <ListChecksIcon aria-hidden className="size-4" />
      {children}
      <ArrowRightIcon
        aria-hidden
        className="size-4 transition-transform duration-150 group-hover/button:translate-x-0.5 motion-reduce:transition-none"
      />
    </Button>
  );
}
