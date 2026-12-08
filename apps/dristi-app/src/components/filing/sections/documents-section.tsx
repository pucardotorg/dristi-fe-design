"use client";

/**
 * List of documents — the evidence checklist the court receives.
 *
 * Source: demo "Documents". One table per group: fixed rows come from the filing (and are
 * badged when the file arrived at intake), custom rows are typed in. Continue is blocked
 * while a required document is missing — the reason is stated in the footer and repeated
 * as a transient message so it is never a silent no-op.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckIcon,
  FileTextIcon,
  InfoIcon,
  PlusIcon,
  RefreshCwIcon,
  Trash2Icon,
  TriangleAlertIcon,
  UploadIcon,
  XIcon,
} from "lucide-react";

import { uid } from "@/lib/filing/blank";
import { targetForRow, unsavedRows } from "@/lib/filing/case-documents";
import { formatBytes } from "@/lib/filing/files";
import { complainantLabel, documentsProgress, findDocumentRow } from "@/lib/filing/selectors";
import { useFiling } from "@/lib/filing/store";
import { useCaseDocuments } from "@/lib/filing/use-case-documents";
import { notify } from "@/components/feedback";
import { useFieldPolicy } from "@/components/filing/field-policy";
import type { CaseDocument, DocumentGroup } from "@/lib/filing/types";
import { REGISTER_CARDS_ONLY, REGISTER_TABLE_ONLY } from "@/components/cases/register-layout";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ConfirmDialog } from "@/components/filing/confirm-dialog";
import { FilingFooter } from "@/components/filing/filing-footer";
import { PANEL_CLASS } from "@/components/filing/form-card";
import { FilingPageHeader } from "@/components/filing/filing-page-header";
import { FilingMain } from "@/components/filing/filing-shell";
import { LabelTip, RequiredMark } from "@/components/filing/form-field";
import { SectionNotice, UnsavedNotice } from "@/components/filing/notices";
import { FilePreviewDialog } from "@/components/filing/upload/file-preview-dialog";
import { pickErrorMessage, useFilePicker } from "@/components/filing/use-file-picker";
import { useTranslations } from "next-intl";

export function DocumentsSection() {
  const t = useTranslations();
  const { draft, update, hrefFor } = useFiling();
  const router = useRouter();
  const policy = useFieldPolicy();
  const showGroup = policy?.documentGroups;
  const guide = policy?.guideMissing === true;
  const groups = showGroup ? draft.documents.filter((g) => showGroup(g.id)) : draft.documents;
  const { remaining } = documentsProgress(groups);
  const { pick, input } = useFilePicker();
  const { attachFile, clearFile, discard, updateDetails, retry } = useCaseDocuments();
  // On a device without this draft's checklist, put the case's documents back in it.
  const unsaved = unsavedRows(draft, groups);
  /** A custom row's name as it was when its field took focus, to save only a change. */
  const nameOnFocus = React.useRef("");

  const [previewId, setPreviewId] = React.useState<string | null>(null);
  // Kept apart from `deleteOpen` so the dialog keeps its wording while it fades out.
  const [deleteTarget, setDeleteTarget] = React.useState<{
    id: string;
    name: string;
    hasFile: boolean;
  } | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  /** The footer's count was pressed: missing required rows now read as field errors. */
  const [reveal, setReveal] = React.useState(false);
  /** Why Continue did nothing, or why a file was refused: the warning toast, in the
      toast's place, rather than an alert pinned to the corner (skill `feedback-states`). */
  const say = React.useCallback((message: string) => {
    notify.warning(message);
  }, []);

  const patchDoc = (docId: string, patch: (doc: CaseDocument) => void) =>
    update((d) => {
      const doc = findDocumentRow(d.documents, docId);
      if (doc) patch(doc);
    });

  /** Where a row's file is kept and saved from: the intake slot it mirrors, or itself. */
  const targetOf = (docId: string) => {
    const doc = findDocumentRow(groups, docId);
    return doc ? targetForRow(draft.intake, doc) : null;
  };

  /**
   * Attach a chosen file to a row. A row that mirrors an intake slot writes to that slot —
   * the store mirrors it back here — so a document is never stored twice.
   */
  const receiveFile = async (docId: string, file: File) => {
    const target = targetOf(docId);
    if (!target) return;
    const error = await attachFile(target, file);
    if (error) say(error);
  };

  /** The tick is kept with the saved document, so a change is sent to the case too. */
  const setDigital = (doc: CaseDocument, digital: boolean) => {
    patchDoc(doc.id, (d) => {
      d.digital = digital;
    });
    const target = targetOf(doc.id);
    if (doc.file && target) void updateDetails(target, { isDigital: digital });
  };

  const uploadDoc = (docId: string) =>
    pick((file, error) => {
      if (error) {
        say(pickErrorMessage(error));
        return;
      }
      if (file) void receiveFile(docId, file);
    });

  /**
   * A custom row goes, with its file; any other row keeps its place and loses its file —
   * on the intake slot it mirrors, which clears this row too.
   */
  const removeDoc = (docId: string) => {
    if (previewId === docId) setPreviewId(null);
    const doc = findDocumentRow(groups, docId);
    const target = targetOf(docId);
    if (!doc || !target) return;
    if (!doc.custom) {
      clearFile(target);
      return;
    }
    discard([target]);
    update((d) => {
      for (const group of d.documents) {
        const index = group.docs.findIndex((row) => row.id === docId);
        if (index !== -1) group.docs.splice(index, 1);
      }
    });
  };

  /**
   * Deleting destroys a stored file or a typed row, so it asks first — the one exception
   * being an empty custom row, where there is nothing to lose by dropping it.
   */
  const askRemoveDoc = (docId: string) => {
    const doc = findDocumentRow(groups, docId);
    if (!doc) return;
    if (!doc.file && !doc.name.trim()) {
      removeDoc(docId);
      return;
    }
    setPreviewId(null);
    setDeleteTarget({ id: docId, name: doc.name.trim(), hasFile: !!doc.file });
    setDeleteOpen(true);
  };

  const addOtherDoc = (groupId: string) =>
    update((d) => {
      const group = d.documents.find((g) => g.id === groupId);
      if (!group) return;
      group.docs.push({
        id: uid("doc"),
        name: "",
        required: false,
        file: null,
        quality: null,
        digital: false,
        custom: true,
      });
    });

  const allDone = remaining === 0;
  const statusText = allDone
    ? t("documentsSection_allRequiredDocumentsAdded")
    : `${remaining} required document${remaining > 1 ? "s" : ""} still needed`;

  const missing = (doc: CaseDocument) => doc.required && !doc.file;
  const flagged = (doc: CaseDocument) => guide && reveal && missing(doc);
  const errorId = (doc: CaseDocument) => `doc-missing-${doc.id}`;

  /**
   * Mark every missing required row and take the reader to the first: scrolled to the
   * middle of the screen with its Upload focused, so Enter picks the file. The table and
   * the phone list both render each row; only the one on screen has a layout box.
   */
  const revealMissing = () => {
    setReveal(true);
    requestAnimationFrame(() => {
      const first = Array.from(
        document.querySelectorAll<HTMLElement>("[data-missing-upload]"),
      ).find((el) => el.getClientRects().length > 0);
      if (!first) return;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      first.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
      first.focus({ preventScroll: true });
    });
  };

  /** A group's heading: the party it belongs to, not "Complainant 1: documents". */
  const groupHeading = (group: DocumentGroup) => {
    if (group.id === "case") return { eyebrow: null, title: "Case documents" };
    const n = Number(group.id.replace("complainant-", ""));
    const c = draft.complainants[n - 1];
    if (!c) return { eyebrow: null, title: group.title };
    return {
      eyebrow: draft.complainants.length > 1 ? `Complainant ${n}` : "Complainant",
      title: complainantLabel(c, n - 1),
    };
  };

  const onContinue = () => {
    // Required documents can be added later: Continue is never blocked here (the footer
    // warns what is still needed, and validate before signing is the final check). The
    // affidavit is the next step; it was once composed on the preview screen, so this used
    // to skip straight there. Bulk's setup (`guide`) still holds until every one is in.
    if (guide && !allDone) {
      say(statusText);
      revealMissing();
      return;
    }
    router.push(hrefFor("affidavit"));
  };

  /** An Upload for a missing required file: found by the guide, invalid once revealed. */
  const missingProps = (doc: CaseDocument) =>
    guide && missing(doc)
      ? {
          "data-missing-upload": "",
          "aria-invalid": reveal || undefined,
          "aria-describedby": reveal ? errorId(doc) : undefined,
        }
      : {};

  /* One row's four cells, written once. The table lays them out as columns; on a phone
     or an upright tablet the same four stack as a list row (see below), so the two
     layouts cannot drift apart. */
  const docCells = (doc: CaseDocument, index: number, group: DocumentGroup) => ({
    name: (
      <>
        {doc.custom ? (
          <Input
            value={doc.name}
            onChange={(e) =>
              patchDoc(doc.id, (d) => {
                d.name = e.target.value;
              })
            }
            // The name is kept with the saved document, so a change is sent to the case too.
            onFocus={() => {
              nameOnFocus.current = doc.name;
            }}
            onBlur={() => {
              if (doc.file && doc.name.trim() !== nameOnFocus.current.trim()) {
                void updateDetails({ kind: "row", id: doc.id }, { displayName: doc.name });
              }
            }}
            placeholder={t("documentsSection_documentName")}
            aria-label={t("documentsSection_documentNameRowValueOfTitle", {
              value: String(index + 1),
              title: group.title,
            })}
          />
        ) : (
          <div className="flex min-h-10 flex-col justify-center gap-0.5">
            <span className="text-body-compact font-medium">
              {doc.name}
              {doc.required ? (
                <>
                  {" "}
                  <RequiredMark />
                </>
              ) : null}
            </span>
            {doc.intakeKey && doc.file && !guide ? (
              <span className="text-caption text-muted-foreground">
                {t("documentsSection_providedAtCaseIntake")}
              </span>
            ) : null}
            {flagged(doc) ? (
              <FieldError id={errorId(doc)}>Upload this to continue</FieldError>
            ) : null}
          </div>
        )}
      </>
    ),
    file: (
      <>
        {doc.file && guide ? (
          /* Bulk: the file sits where Upload sat, at Upload's height and padding, on one
             line, so a filed row and an empty one line up (owner, 2026-11-11). */
          <Button
            type="button"
            variant="ghost"
            // No padding: the icon starts on the column label's line, as Upload's edge does.
            className="group/file h-10 max-w-full justify-start px-0 font-normal hover:bg-transparent has-data-[icon=inline-start]:pl-0"
            onClick={() => setPreviewId(doc.id)}
            aria-label={t("documentsSection_previewName", { name: doc.file.name })}
          >
            <FileTextIcon data-icon="inline-start" className="text-muted-foreground" aria-hidden />
            <span className="min-w-0 truncate underline-offset-4 group-hover/file:underline">
              {doc.file.name}
            </span>
            <span className="shrink-0 text-muted-foreground tabular-nums">
              {formatBytes(doc.file.size)}
            </span>
          </Button>
        ) : doc.file ? (
          <Button
            type="button"
            variant="link"
            className="h-auto min-h-10 max-w-full justify-start px-0 py-1"
            onClick={() => setPreviewId(doc.id)}
            aria-label={t("documentsSection_previewName", { name: doc.file.name })}
          >
            <FileTextIcon data-icon="inline-start" aria-hidden />
            <span className="flex min-w-0 flex-col items-start">
              <span className="max-w-full truncate">{doc.file.name}</span>
              <span className="text-caption font-normal text-muted-foreground tabular-nums">
                {formatBytes(doc.file.size)}
              </span>
            </span>
          </Button>
        ) : (
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => uploadDoc(doc.id)}
              aria-label={`Upload ${doc.name || `row ${index + 1}`}`}
              {...missingProps(doc)}
            >
              <UploadIcon data-icon="inline-start" aria-hidden />
              {t("documentsSection_upload")}
            </Button>
            {/* A native file input's words; the empty slot already says it (guide). */}
            {guide ? null : (
              <span className="text-caption text-muted-foreground">
                {t("documentsSection_noFileChosen")}
              </span>
            )}
          </div>
        )}
      </>
    ),
    digital: (
      <>
        <span className="inline-flex h-10 items-center">
          <Checkbox
            checked={doc.digital}
            onCheckedChange={(checked) => setDigital(doc, checked === true)}
            aria-label={`Natively digital: ${doc.name || `row ${index + 1}`}`}
          />
        </span>
      </>
    ),
    actions: (
      <>
        <div className="flex h-10 items-center justify-end gap-1">
          {doc.file ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => uploadDoc(doc.id)}
                aria-label={`Re-upload ${doc.name || `row ${index + 1}`}`}
                className="text-muted-foreground hover:text-foreground"
              >
                <RefreshCwIcon aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => askRemoveDoc(doc.id)}
                aria-label={`Delete ${doc.name || `row ${index + 1}`}`}
                className="text-muted-foreground hover:text-destructive"
              >
                <Trash2Icon aria-hidden />
              </Button>
            </>
          ) : doc.custom ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => askRemoveDoc(doc.id)}
              aria-label={t("documentsSection_removeRowValue", { value: String(index + 1) })}
              className="text-muted-foreground hover:text-foreground"
            >
              <XIcon aria-hidden />
            </Button>
          ) : null}
        </div>
      </>
    ),
  });

  const previewDoc = previewId ? findDocumentRow(groups, previewId) : undefined;
  const previewFile = previewDoc?.file ?? null;

  return (
    <>
      {input}
      <FilingMain width="wide">
        {guide ? (
          /* Bulk's setup: the sub-step's own name (audit rule 2), and what these papers
             are for, since every other document is added per case (BLK-05). */
          <FilingPageHeader
            title="Documents for every case"
            description="These go on every case in the batch. Each case's own documents are added after the batch is created."
          />
        ) : (
          <FilingPageHeader
            title={t("documentsSection_listOfDocuments")}
            description={t("documentsSection_checkEachOneIsTheRight")}
          />
        )}

        {/* Bulk says this inside the first panel, under its head (below). */}
        {guide ? null : (
          <SectionNotice variant="neutral">
            {t.rich("documentsSection_tickNativelyDigitalForAnOriginal", {
              strong: (chunks) => <strong className="font-semibold">{chunks}</strong>,
            })}
          </SectionNotice>
        )}

        {unsaved.length > 0 ? (
          <UnsavedNotice
            labels={unsaved.map((u) => u.label)}
            error={unsaved[0].error}
            noun="file"
            onRetry={() => retry(unsaved)}
          />
        ) : null}

        {groups.map((group, groupIndex) => {
          const heading = groupHeading(group);
          return (
            <section
              key={group.id}
              aria-labelledby={`doc-group-${group.id}`}
              className="flex flex-col gap-3"
            >
              {guide ? null : (
                /* The case's own papers are its documents, not its "details" (round-3 audit). */
                <h2 id={`doc-group-${group.id}`} className="text-title-s font-semibold">
                  {group.id === "case" ? "Case documents" : group.title}
                </h2>
              )}

              <div className={cn(PANEL_CLASS, "rounded-xl border bg-card")}>
                {guide ? (
                  /* The group's party and its count, as the panel's own head: who these
                   papers belong to, and how many of the required ones are in. */
                  /* One line: whose papers these are, then their role, muted. The name sits on
                   the same left line as the column labels below (24px: the table's 8px inset
                   plus its 16px cell padding). */
                  <div className="flex flex-col gap-2 px-4 pt-6 pb-4 md:pointer-fine:px-6 md:landscape:px-6">
                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                      {/* A clear step above the 14px semibold column labels under it, so the
                        block's title leads (owner, 2026-11-11). */}
                      <h2 id={`doc-group-${group.id}`} className="text-title-s font-semibold">
                        {heading.title}
                      </h2>
                      {heading.eyebrow ? (
                        <span className="text-body-compact text-muted-foreground">
                          {heading.eyebrow}
                        </span>
                      ) : null}
                    </div>
                    {/* The one hint, said quietly inside the panel it explains (owner,
                      2026-11-17: on the canvas it floated), once, in the first panel. */}
                    {groupIndex === 0 ? (
                      <p className="flex items-center gap-2 text-body-compact text-muted-foreground">
                        <InfoIcon aria-hidden className="size-4 shrink-0" />A natively digital file
                        was made on a computer, like an e-signed PDF, not scanned from paper.
                      </p>
                    ) : null}
                  </div>
                ) : null}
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
                            {...missingProps(doc)}
                          >
                            <UploadIcon data-icon="inline-start" aria-hidden />
                            {t("documentsSection_upload")}
                          </Button>
                        )}

                        <label className="flex shrink-0 items-center gap-2 text-body-compact text-muted-foreground">
                          {cells.digital}
                          {t("documentsSection_nativelyDigital")}
                        </label>
                      </li>
                    );
                  })}
                </ul>

                <div className={cn(REGISTER_TABLE_ONLY, "overflow-x-auto", guide && "px-2")}>
                  <Table className="min-w-3xl table-fixed">
                    {/* Fixed column widths so the three groups line up as one list. */}
                    <colgroup>
                      <col className="w-16" />
                      <col />
                      <col className="w-72" />
                      <col className="w-40" />
                      <col className="w-28" />
                    </colgroup>
                    <TableHeader>
                      <TableRow className="border-hairline">
                        <TableHead className="px-4">{t("documentsSection_slNo")}</TableHead>
                        <TableHead>{t("documentsSection_documentName")}</TableHead>
                        <TableHead>{t("documentsSection_file")}</TableHead>
                        {/* The words are centred over the boxes and the tip hangs past them,
                          so the label and its column share one centre line (owner,
                          2026-11-17: the box sat off its heading). */}
                        <TableHead className="text-center">
                          <span className="relative inline-flex items-center">
                            {t.rich("documentsSection_nativelyDigitalTickOnlyForOriginal", {
                              labeltip: (chunks) => (
                                <span className="absolute left-full ml-1 inline-flex items-center">
                                  <LabelTip>{chunks}</LabelTip>
                                </span>
                              ),
                            })}
                          </span>
                        </TableHead>
                        <TableHead className="px-4 text-right">
                          <span className={cn(guide && "sr-only")}>
                            {t("documentsSection_actions")}
                          </span>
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

                            <TableCell className="py-2 text-center align-middle [&:has([role=checkbox])]:pr-4">
                              {cells.digital}
                            </TableCell>

                            <TableCell className="px-4 py-2 align-middle">
                              {cells.actions}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Bulk: 12px here plus the button's own 12px puts its icon on the columns'
                  24px line, with the heading and the labels above it. */}
                <div
                  className={cn(
                    "border-t border-hairline p-2",
                    guide && "md:pointer-fine:px-3 md:landscape:px-3",
                  )}
                >
                  <Button type="button" variant="ghost" onClick={() => addOtherDoc(group.id)}>
                    <PlusIcon data-icon="inline-start" aria-hidden />
                    {t("documentsSection_addOtherDocument")}
                  </Button>
                </div>
              </div>
            </section>
          );
        })}
      </FilingMain>

      <FilingFooter
        backHref={hrefFor("witnesses")}
        onContinue={onContinue}
        // One footer statement, worded and styled as every other section's — completeness
        // is the tab dots' and the preview's job, not a second tinted badge here.
        leading={
          allDone ? (
            <span className="inline-flex items-center gap-2 text-body-compact text-success-ink">
              <CheckIcon className="size-4 shrink-0" aria-hidden />
              {statusText}
            </span>
          ) : guide ? (
            /* The count is the way to what it counts: pressed, it marks each missing row
               and goes to the first (owner, 2026-11-10). */
            <Button
              type="button"
              variant="ghost"
              onClick={revealMissing}
              className="-ml-2 h-auto min-h-10 px-2 text-body-compact font-normal text-foreground"
            >
              <TriangleAlertIcon
                className="text-warning-ink"
                data-icon="inline-start"
                aria-hidden
              />
              <span className="underline decoration-muted-foreground underline-offset-4">
                {statusText}
              </span>
            </Button>
          ) : (
            <span className="inline-flex items-center gap-2 text-body-compact text-muted-foreground">
              <TriangleAlertIcon className="size-4 shrink-0" aria-hidden />
              {statusText}
            </span>
          )
        }
      />

      <FilePreviewDialog
        file={previewFile}
        label={previewDoc?.name || t("documentsSection_thisDocument")}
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
