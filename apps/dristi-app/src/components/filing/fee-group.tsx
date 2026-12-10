import * as React from "react";

import { money } from "@/lib/filing/format";
import type { BilledLine } from "@/lib/filing/selectors";

type FeeGroupProps = {
  title: React.ReactNode;
  caption?: string;
  lines: BilledLine[];
  total: number;
  /** One line — the group's name and its total, no breakdown. */
  summary?: boolean;
};

/**
 * One group of the bill: its lines, and what they come to.
 *
 * A line states its rate and its multiplier whenever it is charged more than once
 * ("₹49 × 3 addresses"), so the number on the right can always be accounted for. The
 * group is a well inside the dialog panel, and its total is the only bold thing in it.
 */
export function FeeGroup({ title, caption, lines, total, summary = false }: FeeGroupProps) {
  if (!lines.length) return null;
  if (summary) {
    return (
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-sunken p-4">
        <h3 className="text-body-compact font-semibold text-foreground">{title}</h3>
        <span className="text-body-compact font-semibold tabular-nums">{money(total)}</span>
      </div>
    );
  }
  return (
    <div className="flex shrink-0 flex-col gap-3 rounded-lg bg-surface-sunken p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-body-compact font-semibold text-foreground">{title}</h3>
        <span className="text-body-compact font-semibold tabular-nums">{money(total)}</span>
      </div>
      {caption ? <p className="text-caption text-muted-foreground">{caption}</p> : null}
      <dl className="flex flex-col divide-y divide-hairline">
        {lines.map((line) => (
          <div key={line.key} className="flex items-baseline justify-between gap-4 py-2">
            <dt className="flex min-w-0 flex-col gap-0.5">
              <span className="text-body-compact text-foreground">
                {line.label}
                {line.unitNote ? (
                  <span className="text-muted-foreground tabular-nums">
                    {" "}
                    · {money(line.rate)} × {line.unitNote}
                  </span>
                ) : null}
              </span>
              {/* What the charge is for — only where a source says so. */}
              {line.note ? (
                <span className="text-caption text-muted-foreground">{line.note}</span>
              ) : null}
            </dt>
            <dd className="shrink-0 text-body-compact font-medium tabular-nums">
              {money(line.amount)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
