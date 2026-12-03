"use client";

import * as React from "react";
import { TriangleAlertIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/**
 * What is left on a step ("8 fields left", "1 of 6 required"), floating at the bottom
 * corner of the form, above the footer, so it stays in view however far the screen is
 * scrolled, and the footer keeps only Back, the save state and the way on (owner,
 * 2026-12-03). It is the way to what it counts: pressed, it goes to the first thing left.
 * It floats over white cards and the warm canvas alike. Separation comes from its edge,
 * not its lift: the card's small raised shadow, and a stroke half again as firm as a
 * hairline, so it reads against white without the heavy input stroke. Black, amber and a
 * long modal shadow were each too loud (owner, 2026-12-03). The number carries the
 * weight; the rest stays muted.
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
        "h-10 gap-2 rounded-full border-foreground/15 bg-card pr-4 pl-3.5 text-body-compact font-normal text-muted-foreground shadow-raised tabular-nums hover:bg-card hover:text-foreground dark:bg-surface-raised [&_strong]:font-semibold [&_strong]:text-foreground",
        className,
      )}
    >
      <TriangleAlertIcon aria-hidden className="text-muted-foreground" />
      {children}
    </Button>
  );
}
