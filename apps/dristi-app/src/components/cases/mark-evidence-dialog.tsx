"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { NumberingDialog } from "@/components/cases/numbering-dialog";
import { useExhibitSeriesLabel } from "@/components/employee/order-numbering-fields";
import { useNumberingContext } from "@/components/employee/use-order-numbering";
import type { CaseRecord } from "@/lib/cases/types";
import { applicationOrderContext } from "@/lib/employee/application-order-draft";
import { addToCaseOrder } from "@/lib/employee/case-order";
import { documentsValue, exhibitSeriesFor, numberingReason } from "@/lib/employee/order-numbering";

export { useCanMarkEvidence } from "@/components/cases/use-numbering-orders";

/** A document being marked: its case file id and name. */
export type MarkTarget = { id: string; title: string };

/**
 * Mark one document, or several together (CFL-24), as evidence. It arranges them, takes the
 * series the state offers (evidence-marking.md EVM-09, EVM-10, §6), and goes on to the
 * case's order with the item in it (EVM-05): the order gives the numbers, not this.
 */
export function MarkEvidenceDialog({
  record,
  documents,
  onOpenChange,
}: {
  record: CaseRecord;
  /** The documents being marked, in the order they take numbers; null closes the dialog. */
  documents: MarkTarget[] | null;
  onOpenChange: (open: boolean) => void;
}) {
  if (!documents) return null;
  return <MarkEvidence record={record} documents={documents} onClose={() => onOpenChange(false)} />;
}

function MarkEvidence({
  record,
  documents,
  onClose,
}: {
  record: CaseRecord;
  documents: MarkTarget[];
  onClose: () => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const seriesLabel = useExhibitSeriesLabel();
  const context = useNumberingContext({ caseId: record.id, record });
  const reason = numberingReason("mark-evidence", context);
  const several = documents.length > 1;

  return (
    <NumberingDialog
      title={t("markEvidenceDialog_markAsEvidence")}
      description={
        several
          ? t("markEvidenceDialog_countDocuments", { count: String(documents.length) })
          : documents[0].title
      }
      documents={documents.map(({ id, title }) => ({ id, name: title }))}
      legend={t("markEvidenceDialog_exhibitSeries")}
      missing={t(
        several
          ? "markEvidenceDialog_chooseTheSeriesTheseDocumentsAre"
          : "markEvidenceDialog_chooseTheSeriesThisDocumentIs",
      )}
      options={exhibitSeriesFor(context).map((series) => ({
        id: series.id,
        label: seriesLabel(series),
      }))}
      unavailable={reason ? t(reason) : undefined}
      onClose={onClose}
      onContinue={(sequence, ids) =>
        router.push(
          addToCaseOrder(
            record,
            "mark-evidence",
            { documents: documentsValue(ids), sequence },
            { ...applicationOrderContext(record, record.nextHearing?.on), numbering: context },
          ),
        )
      }
    />
  );
}
