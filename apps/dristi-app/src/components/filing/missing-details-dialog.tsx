"use client";

import * as React from "react";
import { TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { getStep, type StepId } from "@/lib/filing/steps";
import type { FilingDraft } from "@/lib/filing/types";
import {
  participantSteps,
  stepForValidationField,
  type ValidationError,
} from "@/lib/filing/validation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ChromeDialogContent } from "@/components/chrome/app-chrome";

type MissingDetailsDialogProps = {
  /** What the backend's completeness check reported; `null` keeps the dialog closed. */
  problems: ValidationError[] | null;
  /** The draft the problems belong to: its saved ids say which step each one is on. */
  draft: FilingDraft;
  onClose: () => void;
  /** A "Go to …" button was pressed; the dialog has already asked to close. */
  onGoTo: (step: StepId) => void;
};

/**
 * "Some details are still needed": what the court needs before the filing can be signed,
 * each with a way to the step that fixes it. Shown wherever signing was asked for and the
 * backend found the filing incomplete ("Continue to sign" on Preview, Sign in the rail).
 */
export function MissingDetailsDialog({
  problems,
  draft,
  onClose,
  onGoTo,
}: MissingDetailsDialogProps) {
  const t = useTranslations();
  // A per-participant validate error names its case_participant_id; the saved ids say which
  // step it belongs to (`participants.<uuid>` → complainant / accused / witness).
  const participantStepById = React.useMemo(() => participantSteps(draft), [draft]);

  return (
    <Dialog
      open={!!problems}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <ChromeDialogContent pinned mobileSheet className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("previewSection_someDetailsAreStillNeeded")}</DialogTitle>
          <DialogDescription>{t("previewSection_theCourtNeedsTheseBeforeYou")}</DialogDescription>
        </DialogHeader>

        {/* Scrolls on its own when the list is long, so the header and footer stay put. */}
        <DialogBody>
          <ul className="flex flex-col divide-y divide-hairline">
            {problems?.map((p, i) => {
              const step = stepForValidationField(p.field, p.message, participantStepById);
              return (
                <li key={`${p.field}-${i}`} className="flex items-start justify-between gap-3 py-3">
                  <span className="flex min-w-0 items-start gap-2 text-body-compact">
                    <TriangleAlertIcon
                      className="mt-0.5 size-4 shrink-0 text-warning-ink"
                      aria-hidden
                    />
                    {p.message}
                  </span>
                  {step ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      onClick={() => {
                        onClose();
                        onGoTo(step);
                      }}
                    >
                      {t("previewSection_goToTitle", { title: getStep(step).title })}
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </DialogBody>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t("common_close")}
          </Button>
        </DialogFooter>
      </ChromeDialogContent>
    </Dialog>
  );
}
