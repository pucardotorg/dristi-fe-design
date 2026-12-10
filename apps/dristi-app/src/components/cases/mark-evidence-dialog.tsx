"use client";

import { useState } from "react";
import { notify } from "@/components/feedback";

import { ChoicePillGroup } from "@/components/cases/filing-form-shared";
import { useCaseReader } from "@/components/cases/case-reader";
import { useCourt } from "@/components/court/court-provider";
import { useCourtRole } from "@/components/employee/use-court-role";
import { DiscardQuestion, useDiscardGuard } from "@/components/chrome/discard-guard";
import { FlowDialogContent } from "@/components/chrome/flow-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  EVIDENCE_SIDES,
  markEvidence,
  nextEvidenceNumbers,
  type EvidenceSide,
} from "@/lib/cases/evidence-marks";
import { seatHolds } from "@/lib/employee/seat-roles";
import { useTranslations } from "next-intl";

/**
 * Whether the reader may mark evidence: a member of the court, on the
 * court's own case page, whose seat holds the Evidence marker role (DSB-12;
 * court-roles.md).
 */
export function useCanMarkEvidence(): boolean {
  const onCourtPage = useCaseReader() === "court";
  const seat = useCourtRole();
  const { court } = useCourt();
  return onCourtPage && seatHolds(seat, court, "evidence-marker");
}

/** A document being marked. */
export type MarkTarget = { id: string; title: string; provisionalId?: string | null };

/**
 * Mark one document, or several together (CFL-24), as evidence: choose the side, see
 * the numbers they take, mark them (DSB-13, DSB-14). In the filing dialogs' grammar:
 * the act and the documents in the header, one choice, a sunken footer with the two
 * ways out.
 */
export function MarkEvidenceDialog({
  caseId,
  documents,
  taken,
  onOpenChange,
  onMarked,
}: {
  caseId: string;
  /** The documents being marked, in the order they take numbers; null closes the dialog. */
  documents: MarkTarget[] | null;
  /** Every evidence number already given in the case. */
  taken: (string | null | undefined)[];
  onOpenChange: (open: boolean) => void;
  /** After marking, not after a cancel. */
  onMarked?: () => void;
}) {
  const t = useTranslations();
  const [side, setSide] = useState<EvidenceSide | "">("");
  const [error, setError] = useState<string | undefined>(undefined);
  /* What was open stays drawn while the dialog animates out. */
  const [shown, setShown] = useState(documents);
  if (documents && documents !== shown) {
    setShown(documents);
    setSide("");
    setError(undefined);
  }
  const several = (shown?.length ?? 0) > 1;
  const numbers = side && shown ? nextEvidenceNumbers(taken, side, shown.length) : [];

  const options = EVIDENCE_SIDES.map((item) => ({ id: item.id, label: item.label }));
  /* A side chosen is an entry: Cancel or Escape asks first; a click outside does nothing. */
  const guard = useDiscardGuard(side !== "", () => onOpenChange(false));

  function mark() {
    if (!shown) return;
    if (!side) {
      setError(
        several
          ? t("markEvidenceDialog_chooseTheSideTheseDocumentsAre")
          : t("markEvidenceDialog_chooseTheSideThisDocumentIs"),
      );
      return;
    }
    shown.forEach((document, index) => markEvidence(caseId, document.id, numbers[index]));
    notify.success(
      several
        ? t("markEvidenceDialog_markedAsRange", {
            first: numbers[0],
            last: numbers[numbers.length - 1],
          })
        : t("markEvidenceDialog_markedAsNumber", { number: numbers[0] }),
    );
    onMarked?.();
    onOpenChange(false);
  }

  return (
    <Dialog open={documents !== null} onOpenChange={onOpenChange}>
      <FlowDialogContent
        className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-md"
        {...guard.contentProps}
        {...guard.outsideProps}
      >
        <DialogHeader className="shrink-0 border-b border-hairline px-6 py-4 pr-12 text-left">
          <DialogTitle className="text-title-s font-semibold text-balance">
            {t("markEvidenceDialog_markAsEvidence")}
          </DialogTitle>
          <DialogDescription className="text-body-compact text-pretty">
            {several
              ? t("markEvidenceDialog_countDocuments", { count: String(shown?.length ?? 0) })
              : `${shown?.[0]?.title ?? ""}${shown?.[0]?.provisionalId ? ` · ${shown[0].provisionalId}` : ""}`}
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-6">
          {/* Several at once: the documents, in the order they take numbers, with the
              number each one takes once a side is chosen. */}
          {several && shown ? (
            <ul className="flex flex-col gap-1 rounded-lg bg-surface-sunken p-3 text-body-compact">
              {shown.map((document, index) => (
                <li key={document.id} className="flex items-start justify-between gap-3">
                  <span className="min-w-0">{document.title}</span>
                  {numbers[index] ? (
                    <span className="shrink-0 font-mono font-medium">{numbers[index]}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          <ChoicePillGroup
            legend={t("markEvidenceDialog_markedFor")}
            options={options}
            value={side}
            error={error}
            orientation="column"
            onChange={(value) => {
              setSide(value);
              setError(undefined);
            }}
          />
          {/* The number the choice gives, once there is a choice (DSB-14). */}
          {numbers.length > 0 ? (
            <p className="text-body-compact text-foreground">
              {several
                ? t.rich("markEvidenceDialog_theyBecomeNumbers", {
                    first: numbers[0],
                    last: numbers[numbers.length - 1],
                    span: (chunks) => <span className="font-mono font-medium">{chunks}</span>,
                  })
                : t.rich("markEvidenceDialog_itBecomesNextEvidenceNumber", {
                    nextEvidenceNumber: numbers[0],
                    span: (chunks) => <span className="font-mono font-medium">{chunks}</span>,
                  })}
            </p>
          ) : null}
        </div>
        <footer className="flex shrink-0 flex-col-reverse gap-2 border-t border-hairline bg-surface-sunken px-6 py-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={guard.close}>
            {t("common_cancel")}
          </Button>
          <Button type="button" onClick={mark}>
            {t("markEvidenceDialog_markAsEvidence")}
          </Button>
        </footer>
        <DiscardQuestion guard={guard} />
      </FlowDialogContent>
    </Dialog>
  );
}
