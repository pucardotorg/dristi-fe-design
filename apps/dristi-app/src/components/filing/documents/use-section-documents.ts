"use client";

import { documentChecklist, sectionDocuments } from "@/lib/filing/document-checklist";
import { documentsLocked } from "@/lib/filing/sign-readiness";
import { useFiling } from "@/lib/filing/store";
import type { StepId } from "@/lib/filing/types";
import type { SlotAccess } from "@/components/filing/documents/slot-row";
import { useDocumentSlots } from "@/components/filing/documents/use-document-slots";
import { useInCorrection } from "@/components/filing/posture";

/**
 * A section's own documents for the record on screen, and what can be done to them — what
 * its source panel shows (`SourcePanel`). Read-only while the filing is signed, and in a
 * scrutiny round, where a flagged document is replaced from the correction queue.
 */
export function useSectionDocuments(step: StepId, record?: number) {
  const { draft } = useFiling();
  const inCorrection = useInCorrection();
  const slots = useDocumentSlots();
  const items = sectionDocuments(documentChecklist(draft), step, record);
  const access: SlotAccess = documentsLocked(draft) || inCorrection ? "read" : "edit";
  return { items, slots, accessOf: () => access };
}
