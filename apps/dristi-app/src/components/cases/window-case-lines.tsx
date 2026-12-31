import type { ReactNode } from "react";

/**
 * Which case a window is about, under its title: the case name on a line of its own, a
 * little bolder, then its number (with the type before it, outside the case's own windows)
 * and anything else that places it. One look for every act and filing window (owner,
 * 2026-12-23: name, type, number and court ran together in one grey line).
 *
 * Spans throughout: it sits inside a dialog's description, which is one paragraph.
 */
export function WindowCaseLines({ name, children }: { name: string; children?: ReactNode }) {
  return (
    <span className="mt-1 flex min-w-0 flex-col gap-1 text-body-compact text-muted-foreground">
      <span className="font-medium text-foreground">{name}</span>
      {children ? <span>{children}</span> : null}
    </span>
  );
}
