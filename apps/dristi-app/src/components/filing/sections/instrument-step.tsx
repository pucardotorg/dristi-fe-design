"use client";

import { useFiling } from "@/lib/filing/store";
import { ChequeSection } from "@/components/filing/sections/cheque-section";
import { MandateSection } from "@/components/filing/sections/mandate-section";

/**
 * The step that holds the dishonoured instrument: the cheque on a Section 138 draft, the
 * mandate and its failed debits on a PSS Act draft. Same place in the walk, same route.
 */
export function InstrumentStep() {
  const { draft } = useFiling();
  return draft.caseType === "pss25" ? <MandateSection /> : <ChequeSection />;
}
