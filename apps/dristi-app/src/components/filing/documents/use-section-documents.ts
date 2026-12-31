"use client";

import { useTranslations } from "next-intl";

import { documentChecklist, sectionRecords } from "@/lib/filing/document-checklist";
import { documentsLocked } from "@/lib/filing/sign-readiness";
import { useFiling } from "@/lib/filing/store";
import type { StepId } from "@/lib/filing/types";
import type { SlotAccess } from "@/components/filing/documents/slot-row";
import { useDocumentSlots } from "@/components/filing/documents/use-document-slots";
import { useInCorrection } from "@/components/filing/posture";
import type { PanelGroup } from "@/components/filing/source-panel";

/**
 * A section's documents across all its records, grouped by record, and what can be done
 * to them — what its source panel shows (`SourcePanel`). Every record's documents are
 * listed, so another cheque's missing memo is never hidden; `record` is the one on
 * screen, which the panel follows. Read-only while the filing is signed, and in a
 * scrutiny round, where a flagged document is replaced from the correction queue.
 */
export function useSectionDocuments(step: StepId, record?: number) {
  const t = useTranslations();
  const { draft } = useFiling();
  const inCorrection = useInCorrection();
  const slots = useDocumentSlots();
  const records = sectionRecords(documentChecklist(draft), step);

  const labelOf = (n: number) => {
    const num = String(n + 1);
    if (step === "cheque") return t("chequeSection_chequeN", { n: num });
    if (step === "demand-notice") return t("demandNoticeSection_demandNoticeN", { n: num });
    return t("complainantSection_complainantN", { n: num });
  };
  // Record names only when there are several records to tell apart.
  const labelled = records.filter((r) => r.record !== undefined).length > 1;
  const groups: PanelGroup[] = records.map((r) => ({
    key: r.record === undefined ? "case" : `record-${r.record}`,
    label: labelled
      ? r.record === undefined
        ? t("sourcePanel_wholeCase")
        : labelOf(r.record)
      : undefined,
    current: r.record !== undefined && r.record === record,
    items: r.items,
  }));

  const access: SlotAccess = documentsLocked(draft) || inCorrection ? "read" : "edit";
  return { items: groups.flatMap((g) => g.items), groups, slots, accessOf: () => access };
}
