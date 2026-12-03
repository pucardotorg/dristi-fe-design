"use client";

import * as React from "react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/**
 * What is left on a step ("8 fields left", "1 of 6 required"), floating at the bottom
 * corner of the form, above the footer, so it stays in view however far the screen is
 * scrolled, and the footer keeps only Back, the save state and the way on (owner,
 * 2026-12-03). It is the way to what it counts: pressed, it goes to the first thing left.
 * It floats over white cards and the warm canvas alike. Separation comes from its edge,
 * not its lift: the card's small raised shadow, and a stroke half again as firm as a
 * hairline. One weight and one colour, no icon: an icon, a bold number and lighter words
 * read as three things in a 40px chip (owner, 2026-12-03).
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
        "h-10 rounded-full border-foreground/15 bg-card px-4 text-body-compact font-medium text-foreground shadow-raised tabular-nums hover:bg-accent dark:bg-surface-raised",
        className,
      )}
    >
      {children}
    </Button>
  );
}
