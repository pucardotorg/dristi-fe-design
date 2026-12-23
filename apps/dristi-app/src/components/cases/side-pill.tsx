import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import type { WitnessSideId } from "@/lib/cases/parties";

/**
 * Which side a participant is on, as a pill in the master list — the label for
 * a litigant, the registry's number for a witness.
 *
 * **Status families carrying a role, on the owner's call (2026-08-26).** The DS
 * closes `success` / `destructive` at three treatments each and means them as
 * status — so on this screen the accused wears the colour the system otherwise
 * spends on errors, before any court has decided anything. Asked, and the
 * answer was the green/red pair; the alternatives offered were a filled-vs-
 * outlined neutral pair and grouping the list under side headings. Recorded
 * here because the next person to read `destructive` on this screen will
 * reasonably assume it means what it means everywhere else.
 *
 * The pill always says in words what the colour says, so the side is never
 * colour alone (Laws, rule 7) — the role for a litigant, and for a witness the
 * number, whose prefix already names the side it belongs to.
 *
 * Every pill carries its own solid as a stroke in every state: a `-muted` fill
 * measures 1.07–1.25:1 on the selected row's `accent-strong`, which is no edge
 * at all, and rule 6a names the solid — an existing treatment, not an invented
 * fourth — as the fix. Applied at rest too, so a pill does not change shape
 * when its row is picked. Measured, both themes: strokes land 3.90–4.85:1 on
 * the selected row and labels 4.54–7.91:1 on their own fill.
 *
 * Master list only. The detail pane's badges stay neutral: one pane shows one
 * participant, so there is nothing there to tell apart.
 */
const SIDE_PILL: Record<
  WitnessSideId,
  { variant: "success" | "destructive" | "info"; stroke: string }
> = {
  complainant: { variant: "success", stroke: "border-success" },
  accused: { variant: "destructive", stroke: "border-destructive" },
  /* The court's own witness. Filled like its two siblings rather than left
     hollow: `outline` was the first try, and `border-border` — the loudest
     neutral stroke there is — measures 1.59:1 on the selected row, so the one
     pill that was not a status tint was also the only one without an edge.
     Same data type, same treatment (ui-craft). */
  neither: { variant: "info", stroke: "border-info" },
};

export function SidePill({ side, children }: { side: WitnessSideId; children: ReactNode }) {
  const { variant, stroke } = SIDE_PILL[side];
  return (
    <Badge variant={variant} className={stroke}>
      {children}
    </Badge>
  );
}
