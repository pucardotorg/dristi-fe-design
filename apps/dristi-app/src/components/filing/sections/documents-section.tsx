"use client";

/**
 * Documents — step 9, the one screen that owns the filing's documents (owner,
 * 2026-12-03).
 *
 * Slot rows, no table, grouped and ordered as the court's printed list (PRD §16.4 3.2):
 * "Case details" (each cheque and its memo, each notice and its proofs, the proof of
 * debt), then one group per complainant, each group ending in its own other documents
 * and its own "Add other document" (owner, 2026-12-03). The checklist is derived from the
 * case; the step never adds a cheque, a notice or a complainant — those come from their
 * sections. One file per slot, chosen or dropped on that slot. One count, floating above
 * the footer, which goes to the first document still needed; Continue never blocks:
 * Preview lists what is left, and only signing waits for it.
 *
 * Two postures besides editing: locked while the filing is signed (rows read-only,
 * viewing still works), and a scrutiny return, where only the documents the officer
 * flagged are in play and are replaced from the correction queue (`posture.tsx`).
 */

import * as React from "react";
import { LockIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { uid } from "@/lib/filing/blank";
import { targetForRow, unsavedRows } from "@/lib/filing/case-documents";
import { formatBytes } from "@/lib/filing/files";
import { documentsProgress, findDocumentRow } from "@/lib/filing/selectors";
import { useFiling } from "@/lib/filing/store";
import { useCaseDocuments } from "@/lib/filing/use-case-documents";
import { useFilingSettings } from "@/lib/filing/use-filing-settings";
import { notify } from "@/components/feedback";
import { useFieldPolicy } from "@/components/filing/field-policy";
import type { CaseDocument, DocumentGroup } from "@/lib/filing/types";
import { REGISTER_CARDS_ONLY, REGISTER_TABLE_ONLY } from "@/components/cases/register-layout";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  checklistProgress,
  documentChecklist,
  type ChecklistGroup,
  type ChecklistItem,
} from "@/lib/filing/document-checklist";
import { documentsLocked } from "@/lib/filing/sign-readiness";
import { useFiling } from "@/lib/filing/store";
import { defectState } from "@/lib/tasks/defects";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SlotRow } from "@/components/filing/documents/slot-row";
import { NamingRow, type Naming } from "@/components/filing/documents/naming-row";
import {
  useDocumentSlots,
  type DocumentSlots,
} from "@/components/filing/documents/use-document-slots";
import { useFieldPolicy } from "@/components/filing/field-policy";
import { CountPill } from "@/components/filing/count-pill";
import { FilingFooter } from "@/components/filing/filing-footer";
import { FilingPageHeader } from "@/components/filing/filing-page-header";
import { FilingMain } from "@/components/filing/filing-shell";
import { FormCard } from "@/components/filing/form-card";
import { useCorrection } from "@/components/filing/posture";
import { SourcePanel } from "@/components/filing/source-panel";

export function DocumentsSection() {
  const t = useTranslations();
  const { draft, hrefFor } = useFiling();
  const correction = useCorrection();
  const locked = documentsLocked(draft);

  // A host may show only some of the list's groups (bulk filing: the complainants').
  const showGroup = useFieldPolicy()?.documentGroups;
  const groups = showGroup ? draft.documents.filter((g) => showGroup(g.id)) : draft.documents;
  const { remaining } = documentsProgress(groups);
  const { pick, input } = useFilePicker();
  const { attachFile, clearFile, discard, updateDetails, retry } = useCaseDocuments();
  // Asked only where the state switches it on (public configuration).
  const { nativelyDigital } = useFilingSettings();
  // On a device without this draft's checklist, put the case's documents back in it.
  const unsaved = unsavedRows(draft, groups);
  /** A custom row's name as it was when its field took focus, to save only a change. */
  const nameOnFocus = React.useRef("");

  const [viewing, setViewing] = React.useState<string | null>(null);
  const [naming, setNaming] = React.useState<Naming | null>(null);
  const all = groups.flatMap((g) => g.items);

  const title = (g: ChecklistGroup) =>
    g.kind === "case"
      ? t("documentsSection_caseDetails")
      : t("documentsSection_complainantDocuments", { n: String((g.record ?? 0) + 1) });

  /** In a scrutiny round, the defect on a document, if the officer flagged it. */
  const defectOf = (item: ChecklistItem) =>
    correction && item.target.kind === "slot"
      ? correction.defectForSlot(correction.step, item.target.key)
      : null;

  /** `inContext`: the group's title names the record, so the row drops it from the name. */
  const row = (item: ChecklistItem, inContext: boolean) => {
    if (naming && naming.id === item.id) {
      return (
        <NamingRow
          key={item.id}
          naming={naming}
          onChange={(value) => setNaming({ ...naming, value })}
          onCancel={() => setNaming(null)}
          onSave={() => {
            slots.rename(item, naming.value);
            setNaming(null);
          }}
          isNew={false}
          slots={slots}
        />
      );
    }
    const defect = defectOf(item);
    const access = locked || correction ? "read" : "edit";
    const slotRow = (
      <SlotRow
        key={item.id}
        item={item}
        access={access}
        problem={slots.problemOf(item.id)}
        confirming={slots.confirming === item.id}
        onChoose={() => slots.choose(item)}
        onRetry={() => slots.retry(item)}
        onAskRemove={() => slots.setConfirming(item.id)}
        onCancelRemove={() => slots.setConfirming(null)}
        onRemove={() => {
          if (viewing === item.id) setViewing(null);
          slots.remove(item);
        }}
        onDrop={(dropped) => slots.drop(item, dropped)}
        onView={() => setViewing(item.id)}
        onDigitalChange={item.rowId ? (v) => slots.setDigital(item, v) : undefined}
        onRename={item.custom ? () => setNaming({ id: item.id, value: item.name }) : undefined}
        nameInContext={inContext}
      />
    );
    if (!correction) return slotRow;
    if (defect) {
      return (
        <FlaggedSlot key={item.id} item={item} defectN={defect.n} slots={slots}>
          {slotRow}
        </FlaggedSlot>
      );
    }
    /* Untouched by scrutiny: off the screen unless "show full filing" brings it back, and
       then visibly out of play. */
    if (!correction.showAll) return null;
    return (
      <div key={item.id} inert className="opacity-45">
        {slotRow}
      </div>
    );
  };

  const canAddOther = !locked && !correction;

  return (
    <>
      {slots.input}
      {slots.live}
      <FilingMain sourceOpen={!!viewing}>
        <div className="flex flex-col gap-2">
          <FilingPageHeader title={t("documentsSection_documents")} />
          {/* Without it, rows with no controls would read as broken. */}
          {locked ? (
            <p className="flex items-center gap-2 text-body-compact text-muted-foreground">
              <LockIcon className="size-4 shrink-0" aria-hidden />
              {t("documentsSection_lockedWhileSigning")}
            </p>
          ) : null}
        </div>

        {nativelyDigital ? (
          <SectionNotice variant="neutral">
            {t.rich("documentsSection_tickNativelyDigitalForAnOriginal", {
              strong: (chunks) => <strong className="font-semibold">{chunks}</strong>,
            })}
          </SectionNotice>
        ) : null}

        {unsaved.length > 0 ? (
          <UnsavedNotice
            labels={unsaved.map((u) => u.label)}
            error={unsaved[0].error}
            noun="file"
            onRetry={() => retry(unsaved)}
          />
        ) : null}

        {groups.map((group) => (
          <section key={group.id} className="flex flex-col gap-3">
            <h2 className="text-title-s font-semibold">{group.title}</h2>

            <div className={cn(PANEL_CLASS, "rounded-xl border bg-card")}>
              {/* Phone and upright tablet: a list. The table's fixed columns need about
                  830px before the name gets any room; under that they overlapped. */}
              <ul className={cn(REGISTER_CARDS_ONLY, "divide-y divide-hairline")}>
                {group.docs.map((doc, index) => {
                  const cells = docCells(doc, index, group);
                  return (
                    /* Phone: the three parts stack. Upright tablet (from `sm`): one row per
                       document, the name on the left, then "Natively digital", then
                       the file or Upload in a fixed column on the right, so the list
                       reads across like the table it stands in for and a row is 64px,
                       not 140. */
                    <li
                      key={doc.id}
                      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-6 sm:py-3"
                    >
                      {/* The name leads, numbered as the court's list numbers it. */}
                      <div className="flex min-w-0 items-start gap-2 sm:flex-1">
                        <span className="flex h-10 shrink-0 items-center text-body-compact tabular-nums text-muted-foreground">
                          {index + 1}.
                        </span>
                        <div className="min-w-0 flex-1">{cells.name}</div>
                        {!doc.file && doc.custom ? cells.actions : null}
                      </div>

                      {doc.file ? (
                        /* The upload step's filled pill: the file, then what can be done
                           to it, in one sunken row. */
                        <div className="flex items-center gap-1 rounded-lg bg-surface-sunken py-1 pr-1 pl-3 sm:order-last sm:w-64 sm:shrink-0">
                          <div className="min-w-0 flex-1">{cells.file}</div>
                          {cells.actions}
                        </div>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          // Edge to edge on a phone; on a tablet it fills the row's
                          // right-hand column, the same width a filed document takes.
                          className="w-full sm:order-last sm:w-64 sm:shrink-0"
                          onClick={() => uploadDoc(doc.id)}
                          aria-label={`Upload ${doc.name || `row ${index + 1}`}`}
                        >
                          <UploadIcon data-icon="inline-start" aria-hidden />
                          {t("documentsSection_upload")}
                        </Button>
                      )}

                      {nativelyDigital ? (
                        <label className="flex shrink-0 items-center gap-2 text-body-compact text-muted-foreground">
                          {cells.digital}
                          {t("documentsSection_nativelyDigital")}
                        </label>
                      ) : null}
                    </li>
                  );
                })}
              </ul>

              <div className={cn(REGISTER_TABLE_ONLY, "overflow-x-auto")}>
                <Table className="min-w-3xl table-fixed">
                  {/* Fixed column widths so the three groups line up as one list. */}
                  <colgroup>
                    <col className="w-16" />
                    <col />
                    <col className="w-72" />
                    {nativelyDigital ? <col className="w-40" /> : null}
                    <col className="w-28" />
                  </colgroup>
                  <TableHeader>
                    <TableRow className="border-hairline">
                      <TableHead className="px-4">{t("documentsSection_slNo")}</TableHead>
                      <TableHead>{t("documentsSection_documentName")}</TableHead>
                      <TableHead>{t("documentsSection_file")}</TableHead>
                      {nativelyDigital ? (
                        <TableHead className="text-center">
                          <span className="inline-flex items-center gap-1">
                            {t.rich("documentsSection_nativelyDigitalTickOnlyForOriginal", {
                              labeltip: (chunks) => <LabelTip>{chunks}</LabelTip>,
                            })}
                          </span>
                        </TableHead>
                      ) : null}
                      <TableHead className="px-4 text-right">
                        {t("documentsSection_actions")}
                      </TableHead>
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {group.docs.map((doc, index) => {
                      const cells = docCells(doc, index, group);
                      return (
                        <TableRow key={doc.id} className="border-hairline">
                          <TableCell className="px-4 py-2 align-middle text-muted-foreground tabular-nums">
                            {index + 1}
                          </TableCell>

                          <TableCell className="py-2 align-middle whitespace-normal">
                            {cells.name}
                          </TableCell>

                          <TableCell className="py-2 align-middle whitespace-normal">
                            {cells.file}
                          </TableCell>

                          {nativelyDigital ? (
                            <TableCell className="py-2 text-center align-middle">
                              {cells.digital}
                            </TableCell>
                          ) : null}

                          <TableCell className="px-4 py-2 align-middle">{cells.actions}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              <div className="border-t border-hairline p-2">
                <Button type="button" variant="ghost" onClick={() => addOtherDoc(group.id)}>
                  <PlusIcon data-icon="inline-start" aria-hidden />
                  {t("documentsSection_addOtherDocument")}
                </Button>
              </div>
            </div>
          </section>
        ))}
      </FilingMain>

      <FilingFooter
        backHref={hrefFor("witnesses")}
        continueHref={hrefFor("affidavit")}
        // Said as every step's pill says it, "N … left", not as a share done (2026-12-11).
        pill={
          total > 0 && done < total ? (
            <CountPill onClick={goToFirstMissingSlot}>
              {total - done === 1
                ? t("missingFields_oneDocumentLeft")
                : t("missingFields_countDocumentsLeft", { count: String(total - done) })}
            </CountPill>
          ) : undefined
        }
      />

      <FilePreviewDialog
        file={previewFile}
        label={previewDoc?.name || t("documentsSection_thisDocument")}
        caseId={draft.caseId}
        onClose={() => setPreviewId(null)}
        onReplace={() => {
          if (previewId) uploadDoc(previewId);
        }}
        onDelete={() => {
          if (previewId) askRemoveDoc(previewId);
        }}
      >
        {previewDoc?.quality === "bad" ? (
          <Alert variant="warning">
            <TriangleAlertIcon aria-hidden />
            <AlertDescription>
              {t("documentsSection_thisScanLooksBlurryOrCropped")}
            </AlertDescription>
          </Alert>
        ) : null}
        {previewDoc?.quality === "good" ? (
          <Alert variant="success">
            <CheckIcon aria-hidden />
            <AlertDescription>
              {t("documentsSection_thisDocumentIsClearAndReadable")}
            </AlertDescription>
          </Alert>
        ) : null}
      </FilePreviewDialog>

      <ConfirmDialog
        note={t("documentsSection_thisCannotBeUndone")}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Remove ${deleteTarget?.name || "this document"}`}
        description={
          deleteTarget?.hasFile
            ? t("documentsSection_areYouSureYouWantTo")
            : t("documentsSection_areYouSureYouWantToRemove")
        }
        confirmLabel={t("documentsSection_yesRemove")}
        onConfirm={() => {
          setDeleteOpen(false);
          if (deleteTarget) removeDoc(deleteTarget.id);
        }}
      />
    </>
  );
}

/**
 * A flagged document in a scrutiny round: a rule down its left, and the queue's Replace
 * reaches this slot's picker (`registerReplace`), so the replacement is made where the
 * officer's note is.
 */
function FlaggedSlot({
  item,
  defectN,
  slots,
  children,
}: {
  item: ChecklistItem;
  defectN: number;
  slots: DocumentSlots;
  children: React.ReactNode;
}) {
  const correction = useCorrection();
  const register = correction?.registerReplace;
  const key = item.target.kind === "slot" ? item.target.key : null;
  const choose = React.useCallback(() => slots.choose(item), [slots, item]);
  React.useEffect(() => {
    if (!register || !key) return;
    return register(key, choose);
  }, [register, key, choose]);

  const defect = key ? correction?.defectForSlot(correction.step, key) : null;
  const resolved = !!defect && defectState(defect, correction?.valueOf(defect)) === "resolved";
  const active = correction?.activeDefect === defectN;
  return (
    <div
      id={`defect-${defectN}`}
      data-defect-group
      data-defect={defectN}
      className={cn(
        "scroll-mt-6 border-l-2 pl-3 transition-colors",
        resolved ? "border-l-success-ink" : active ? "border-l-primary" : "border-l-border",
      )}
    >
      {children}
    </div>
  );
}

/** The first required document still needed, in the middle of the screen, its Add file focused. */
function goToFirstMissingSlot() {
  const row = document.querySelector<HTMLElement>("[data-missing-slot]");
  if (!row) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  row.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
  row.querySelector<HTMLElement>("button:not([disabled])")?.focus({ preventScroll: true });
}
