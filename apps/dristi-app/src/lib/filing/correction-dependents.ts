/**
 * Fields a flagged answer opens or closes.
 *
 * "Whether delivered?" decides whether the form asks for a delivery date or for a return date
 * and reason; "deposited in the payee's bank?" decides which bank and police station it asks
 * for. In e-filing the section shows the branch the answer picks. In a correction only flagged
 * fields are open, so changing the answer would leave the branch it opens hidden and empty,
 * and the backend would refuse the filing for the missing values. A field listed here is
 * unlocked while its flagged parent's current answer calls for it.
 */

import type { Defect } from "@/lib/tasks/types";
import type { FilingDraft, StepId } from "./types";
import { readTarget } from "./targets";

type Branches = Partial<Record<"yes" | "no", readonly string[]>>;

const DEPENDENTS: Record<string, Branches> = {
  "demand-notice.delivered": {
    yes: ["deliveryDate", "replied"],
    no: ["returnDate", "nonDeliveryReason"],
  },
  "jurisdiction.deposited": {
    yes: ["ifsc", "payeeBankName", "payeeBankBranch", "payeePolice"],
    no: ["drawerPolice"],
  },
  "jurisdiction.otherPending": {
    yes: ["otherCases.court", "otherCases.caseNumber"],
  },
};

/** Is this field open because a flagged answer on the same record currently asks for it? */
export function isOpenedByFlaggedAnswer(
  defects: readonly Defect[],
  draft: FilingDraft,
  step: StepId,
  instance: number,
  field: string,
): boolean {
  return defects.some((defect) => {
    const target = defect.target;
    if (target.kind !== "field" || target.step !== step) return false;
    if ((target.instance ?? 0) !== instance) return false;
    const branches = DEPENDENTS[`${target.step}.${target.field}`];
    if (!branches) return false;
    const answer = readTarget(draft, target);
    if (answer !== "yes" && answer !== "no") return false;
    return branches[answer]?.includes(field) ?? false;
  });
}
