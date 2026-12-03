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
 * Raised like the viewer's zoom pill, so it reads as sitting over the page, not in it.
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
        "h-10 rounded-full border-hairline bg-card px-4 text-body-compact font-normal text-foreground shadow-raised tabular-nums hover:bg-accent",
        className,
      )}
    >
      <TriangleAlertIcon data-icon="inline-start" aria-hidden className="text-muted-foreground" />
      {children}
    </Button>
  );
}
