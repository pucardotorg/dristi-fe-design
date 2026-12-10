"use client";

import * as React from "react";

import { ChromeDialogContent } from "@/components/chrome/app-chrome";
import { DiscardQuestion, useDiscardGuard } from "@/components/chrome/discard-guard";
import { StatusLine, notify } from "@/components/feedback";
import { useCaseNumber, useCourt, useCourtText } from "@/components/court/court-provider";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { FieldError } from "@/components/ui/field";
import { useCaseFileTree } from "@/components/cases/use-case-file-tree";
import { buildCaseFileBundle, saveBlob } from "@/lib/cases/case-file-bundle";
import {
  LINKED_KIND_ORDER,
  caseFileBundleTree,
  caseFileSectionChoices,
  choiceIds,
  keepPicked,
  type LinkedKind,
} from "@/lib/cases/case-file-download";
import type { CaseFileDocument, CaseRecord } from "@/lib/cases/types";
import { useCaseFile } from "@/lib/cases/use-case-file";
import { useTranslations } from "next-intl";
import { translateText } from "@/i18n/translate-text";

type Format = "pdf" | "zip" | "sections";

const FORMATS: { value: Format; label: string }[] = [
  {
    value: "pdf",
    label: "downloadCaseFileDialog_fullCaseFileOnePdf",
  },
  {
    value: "zip",
    label: "downloadCaseFileDialog_fullCaseFileSeparateFiles",
  },
  {
    value: "sections",
    label: "downloadCaseFileDialog_onlySomeSections",
  },
];

const LINKED_KIND_LABEL: Record<LinkedKind, string> = {
  attachments: "downloadCaseFileDialog_documentsAttached",
  objections: "downloadCaseFileDialog_objections",
  reports: "downloadCaseFileDialog_executionReports",
  orders: "downloadCaseFileDialog_orders",
};

const NO_DOCUMENTS: CaseFileDocument[] = [];

/**
 * ACT-01, case-file.md CFL-10 to CFL-14. The download follows the case file on screen:
 * the same sections, sub-sections and numbers, read from the same tree
 * (`useCaseFileTree`). The one PDF and the chosen sections are compiled in the browser
 * (`case-file-bundle`); the ZIP is not built yet and only confirms the request.
 */
export function DownloadCaseFileDialog({
  open,
  onOpenChange,
  record,
  caseNumber,
  title,
  court,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  record: CaseRecord;
  caseNumber: string;
  title: string;
  court: string;
}) {
  const t = useTranslations();
  /* CFL-15: a court may leave the one PDF out; the separate files are then the default. */
  const offersPdf = useCourt().profile.caseFileSinglePdf;
  const formats = FORMATS.filter((item) => offersPdf || item.value !== "pdf");
  const defaultFormat: Format = offersPdf ? "pdf" : "zip";
  const [chosenFormat, setFormat] = React.useState<Format>(defaultFormat);
  const format: Format = !offersPdf && chosenFormat === "pdf" ? "zip" : chosenFormat;
  /* Ids of the sections, or sub-sections, picked (`choiceIds`). */
  const [picked, setPicked] = React.useState<Set<string>>(() => new Set());
  /* CFL-11: kinds of linked document left out of every section. */
  const [leftOut, setLeftOut] = React.useState<Set<LinkedKind>>(() => new Set());
  const [missing, setMissing] = React.useState(false);
  const [preparing, setPreparing] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  /* Read only while the window is open: the header is on every tab. */
  const caseFile = useCaseFile(record.id, open);
  const documents = caseFile.status === "ready" ? caseFile.documents : NO_DOCUMENTS;
  const { tree } = useCaseFileTree(record, documents);
  const choices = caseFileSectionChoices(tree);
  /* A failure belongs to the attempt that failed: a reopened window starts clean. */
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setFailed(false);
  }
  // The PDF is drawn outside the DOM, so the court text layer never reaches
  // it: re-voice for the selected state here, as the header shows them.
  const localNumber = useCaseNumber();
  const localText = useCourtText();
  /* The choices outlive a close, so discarding is what puts them back. */
  const guard = useDiscardGuard(
    !preparing && (format !== defaultFormat || picked.size > 0 || leftOut.size > 0),
    () => {
      setFormat(defaultFormat);
      setPicked(new Set());
      setLeftOut(new Set());
      setMissing(false);
      onOpenChange(false);
    },
  );

  function togglePicked(ids: string[], checked: boolean) {
    setFailed(false);
    setMissing(false);
    setPicked((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function toggleKind(kind: LinkedKind, included: boolean) {
    setFailed(false);
    setLeftOut((current) => {
      const next = new Set(current);
      if (included) next.delete(kind);
      else next.add(kind);
      return next;
    });
  }

  async function download() {
    if (format === "zip") {
      notify.success(t("downloadCaseFileDialog_preparingYourDownload"), {
        description: `${caseNumber}. It will start in a moment.`,
      });
      onOpenChange(false);
      return;
    }
    if (format === "sections" && picked.size === 0) {
      setMissing(true);
      // Straight to what is missing: the first section's box.
      if (choices[0]) document.getElementById(`download-section-${choices[0].id}`)?.focus();
      return;
    }
    setPreparing(true);
    setFailed(false);
    try {
      if (caseFile.status !== "ready") throw new Error("The case file has not loaded.");
      // Picked sections keep their case-file numbers, so the docket pages
      // still point at the same place in the tree.
      const bundle = caseFileBundleTree(
        tree,
        format === "sections" ? keepPicked(picked, leftOut, documents) : () => true,
      );
      const number = localNumber(caseNumber);
      const blob = await buildCaseFileBundle(bundle, {
        caseNumber: number,
        title: localText(title),
        court: localText(court),
      });
      saveBlob(blob, `${number.replace(/[^\w-]+/g, "-")}-case-file.pdf`);
      onOpenChange(false);
    } catch {
      /* The window is still open, so the failure is said inside it, never as a toast
         behind it (skill `feedback-states`). */
      setFailed(true);
    } finally {
      setPreparing(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ChromeDialogContent
        className="flex max-h-[calc(100dvh---spacing(12))] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg"
        {...guard.contentProps}
        {...guard.outsideProps}
      >
        <DialogHeader className="gap-1 border-b border-hairline px-6 py-4 text-left">
          <DialogTitle className="text-title-s font-semibold">
            {t("downloadCaseFileDialog_downloadCaseFile")}
          </DialogTitle>
          <p className="font-mono text-caption font-medium text-muted-foreground">{caseNumber}</p>
        </DialogHeader>

        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-6 py-4">
          <RadioGroup
            value={format}
            onValueChange={(value) => {
              setFormat(value as Format);
              setFailed(false);
            }}
            aria-label={t("downloadCaseFileDialog_whatToDownload")}
            className="flex flex-col gap-1"
          >
            {formats.map((item) => (
              <div key={item.value} className="flex min-h-8 items-center gap-2">
                <RadioGroupItem value={item.value} id={`download-${item.value}`} />
                <Label htmlFor={`download-${item.value}`}>{translateText(t, item.label)}</Label>
              </div>
            ))}
          </RadioGroup>

          {/* CFL-11: the sections on screen, with their numbers and sub-sections, and
              the kinds of linked document to bring along. */}
          {format === "sections" ? (
            caseFile.status === "ready" ? (
              <>
                {missing ? (
                  <FieldError role="alert">
                    {t("downloadCaseFileDialog_chooseAtLeastOneSection")}
                  </FieldError>
                ) : null}
                <fieldset className="flex flex-col gap-1 rounded-lg bg-surface-sunken p-3">
                  <legend className="sr-only">
                    {t("downloadCaseFileDialog_sectionsToInclude")}
                  </legend>
                  {choices.map((choice) => {
                    const ids = choiceIds(choice);
                    const count = ids.filter((id) => picked.has(id)).length;
                    return (
                      <div key={choice.id} className="flex flex-col gap-1">
                        <div className="flex min-h-8 items-center gap-2">
                          <Checkbox
                            id={`download-section-${choice.id}`}
                            checked={
                              count === ids.length ? true : count > 0 ? "indeterminate" : false
                            }
                            aria-invalid={missing || undefined}
                            onCheckedChange={(checked) => togglePicked(ids, checked === true)}
                          />
                          <Label
                            htmlFor={`download-section-${choice.id}`}
                            className="gap-2 font-normal"
                          >
                            <span className="tabular-nums text-muted-foreground">
                              {choice.number}
                            </span>
                            {choice.label}
                          </Label>
                        </div>
                        {choice.parts.map((part) => (
                          <div key={part.id} className="flex min-h-8 items-center gap-2 pl-6">
                            <Checkbox
                              id={`download-section-${part.id}`}
                              checked={picked.has(part.id)}
                              onCheckedChange={(checked) =>
                                togglePicked([part.id], checked === true)
                              }
                            />
                            <Label
                              htmlFor={`download-section-${part.id}`}
                              className="gap-2 font-normal"
                            >
                              <span className="tabular-nums text-muted-foreground">
                                {part.number}
                              </span>
                              {part.label}
                            </Label>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </fieldset>
                <fieldset className="flex flex-col gap-1">
                  <legend className="mb-1 text-body-compact font-medium">
                    {t("downloadCaseFileDialog_withEachDocument")}
                  </legend>
                  {LINKED_KIND_ORDER.map((kind) => (
                    <div key={kind} className="flex min-h-8 items-center gap-2">
                      <Checkbox
                        id={`download-kind-${kind}`}
                        checked={!leftOut.has(kind)}
                        onCheckedChange={(checked) => toggleKind(kind, checked === true)}
                      />
                      <Label htmlFor={`download-kind-${kind}`} className="font-normal">
                        {translateText(t, LINKED_KIND_LABEL[kind])}
                      </Label>
                    </div>
                  ))}
                </fieldset>
              </>
            ) : caseFile.status === "loading" ? (
              <div className="flex flex-col gap-2" aria-busy>
                {Array.from({ length: 5 }, (_, index) => (
                  <Skeleton key={index} className="h-6 w-full max-w-64 rounded-md" />
                ))}
              </div>
            ) : (
              <StatusLine tone="error" title={t("downloadCaseFileDialog_theCaseFileCouldNotBe")}>
                {t("casesCaseFile_refreshThePageToTryAgain")}
              </StatusLine>
            )
          ) : null}

          {failed ? (
            <StatusLine tone="error" title={t("downloadCaseFileDialog_theCaseFileCouldNotBe")}>
              {t("downloadCaseFileDialog_tryAgainNothingWasDownloaded")}
            </StatusLine>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-hairline px-6 py-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={guard.close}>
            {t("common_cancel")}
          </Button>
          <Button type="button" disabled={preparing} onClick={download}>
            {preparing
              ? t("downloadCaseFileDialog_preparing")
              : t("downloadCaseFileDialog_download")}
          </Button>
        </div>
        <DiscardQuestion guard={guard} />
      </ChromeDialogContent>
    </Dialog>
  );
}
