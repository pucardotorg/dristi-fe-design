"use client";

/**
 * Case documents upload — the intake step that runs before the filing form.
 *
 * One card per cheque, per demand notice and per party, supporting documents at the end,
 * each holding DS
 * `DocumentSlot` rows. A file arrives by drop or by the picker; it is stored (IndexedDB)
 * and saved to the backend case (`useCaseDocuments`). Everything is written to
 * `draft.intake`, so add, remove and delete all persist.
 *
 * The screen keeps one progress statement (the block under the title). The footer only
 * says whether the step is ready, never the same count in a second voice.
 *
 * This route renders outside the sidebar shell, so it carries its own full-height column.
 */

import * as React from "react";
import { CreditCardIcon, MailIcon, PlusIcon, UserIcon } from "lucide-react";

import {
  intakeInstrumentGroup,
  intakeNoticeGroup,
  intakeOtherPartyDoc,
  intakePartyGroup,
  uniqueSlotKeys,
  type CaseRecordKind,
} from "@/lib/filing/blank";
import { unsavedDocuments, type DocumentTarget } from "@/lib/filing/case-documents";
import { findIntakeSlot, intakeSlots } from "@/lib/filing/selectors";
import { FILINGS_HOME } from "@/lib/filing/steps";
import { useFiling } from "@/lib/filing/store";
import { useCaseDocuments } from "@/lib/filing/use-case-documents";
import { useRemoveCaseRecord } from "@/lib/filing/use-remove-case-record";
import { cn } from "@/lib/utils";
import type { Intake } from "@/lib/filing/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/filing/confirm-dialog";
import { FilingFooter } from "@/components/filing/filing-footer";
import { FilingPageHeader } from "@/components/filing/filing-page-header";
import { FilingMain } from "@/components/filing/filing-shell";
import { PANEL_CLASS } from "@/components/filing/form-card";
import { SectionNotice, UnsavedNotice } from "@/components/filing/notices";
import { useInCorrection } from "@/components/filing/posture";
import { DocumentCard } from "@/components/filing/upload/document-card";
import { FilePreviewDialog } from "@/components/filing/upload/file-preview-dialog";
import { IntakeSlotRow } from "@/components/filing/upload/slot-row";
import {
  dragCarriesFiles,
  dropProblemMessage,
  useDropTarget,
  type DroppedFiles,
} from "@/components/filing/upload/use-drop-target";
import { pickErrorMessage, useFilePicker } from "@/components/filing/use-file-picker";
import { useTranslations } from "next-intl";

/* ───────────────────────────── Draft helpers ───────────────────────────── */

function takenKeys(intake: Intake): Set<string> {
  return new Set(intakeSlots(intake).map((s) => s.key));
}

const slotTarget = (key: string): DocumentTarget => ({ kind: "slot", key });

/* ───────────────────────── What a removal will cost ────────────────────── */

type Pending =
  | { kind: "cheque"; index: number }
  | { kind: "notice"; index: number }
  | { kind: "party"; index: number }
  | { kind: "slot"; key: string };

/* ───────────────────────────────── Screen ──────────────────────────────── */

/** The first cards' words: a cheque, or on a PSS Act draft a failed debit (brief §8). */
const S138_COPY = {
  description: "uploadSection_addThePapersYouAlreadyHave",
  instruments: "uploadSection_theCheques",
  instrumentN: "uploadSection_chequeN",
  removeInstrumentN: "uploadSection_removeChequeN",
  addInstrument: "uploadSection_addAnotherCheque",
  supporting: "uploadSection_supportingDocuments",
} as const;

const PSS_COPY = {
  description: "uploadSection_addThePapersYouAlreadyHavePss",
  instruments: "uploadSection_theFailedDebits",
  instrumentN: "uploadSection_failedDebitN",
  removeInstrumentN: "uploadSection_removeFailedDebitN",
  addInstrument: "uploadSection_addAnotherFailedDebit",
  supporting: "uploadSection_mandateAndLoanPapers",
} as const satisfies Record<keyof typeof S138_COPY, string>;

export function UploadSection() {
  const t = useTranslations();
  const { draft, update, hrefFor } = useFiling();
  const intake = draft.intake;
  const pss = draft.caseType === "pss25";
  const copy = pss ? PSS_COPY : S138_COPY;
  /* In a correction round the bundle itself is fixed: a flagged document is *replaced*,
     never removed, and nothing is added. Only the officer's flags open anything (D3). */
  const inCorrection = useInCorrection();
  const { pick, input } = useFilePicker();

  const [previewKey, setPreviewKey] = React.useState<string | null>(null);
  const [pickError, setPickError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState<Pending | null>(null);
  /** Additions and removals, for screen readers. */
  const [announcement, setAnnouncement] = React.useState("");

  const announce = React.useCallback((message: string) => setAnnouncement(message), []);

  const { attachFile, clearFile, retry } = useCaseDocuments();
  // On a device without this draft's checklist, put the case's documents back in it.
  const removeRecord = useRemoveCaseRecord();
  const unsaved = unsavedDocuments(draft);

  /** Store the chosen file on a slot, and save it to the case. */
  const receiveFile = React.useCallback(
    async (key: string, file: File) => {
      const error = await attachFile(slotTarget(key), file);
      if (error) setPickError(error);
    },
    [attachFile],
  );

  /** Choose (or re-upload) a file for a slot. */
  const chooseFile = React.useCallback(
    (key: string) => {
      setPickError(null);
      pick((file, error) => {
        if (error) {
          setPickError(pickErrorMessage(error));
          return;
        }
        if (!file) return;
        const label = findIntakeSlot(intake, key)?.label ?? "this document";
        announce(t("uploadSection_nameAddedForLabel", { name: file.name, label }));
        void receiveFile(key, file);
      });
    },
    [pick, intake, receiveFile, announce, t],
  );

  /** Dropped files fill `keys` in order — empty required slots first. */
  const dropIntoKeys = React.useCallback(
    (keys: string[], dropped: DroppedFiles) => {
      setPickError(null);
      const used = Math.min(dropped.files.length, keys.length);
      for (let i = 0; i < used; i += 1) void receiveFile(keys[i], dropped.files[i]);

      const problem = dropProblemMessage(dropped.rejected, dropped.files.length - used);
      if (problem) setPickError(problem);
      if (used > 0) {
        announce(
          used === 1
            ? t("uploadSection_nameAdded", { name: dropped.files[0].name })
            : t("uploadSection_usedFilesAddedToTheNext", { used: String(used) }),
        );
      } else if (problem) {
        announce(t("uploadSection_nothingWasAddedFromThatDrop"));
      }
    },
    [receiveFile, announce, t],
  );

  const deleteFile = (key: string) => {
    if (previewKey === key) setPreviewKey(null);
    const slot = findIntakeSlot(intake, key);
    clearFile(slotTarget(key));
    announce(`Removed the file for ${slot?.label ?? "that document"}.`);
  };

  const addCheque = () =>
    update((d) => {
      const group = intakeInstrumentGroup(d.intake.cheques.length + 1, d.caseType);
      group.slots = uniqueSlotKeys(group.slots, takenKeys(d.intake));
      d.intake.cheques.push(group);
    });

  /* A card is its form record — a cheque, a notice, or (every party) a complainant — so
     the record goes with it, and the two stay the same in number. */
  const removeCard = (kind: CaseRecordKind, index: number, name: string) => {
    if (removeRecord(kind, index)) announce(t("uploadSection_nameRemoved", { name }));
  };

  const addNotice = () =>
    update((d) => {
      const group = intakeNoticeGroup(d.intake.notices.length + 1);
      group.slots = uniqueSlotKeys(group.slots, takenKeys(d.intake));
      d.intake.notices.push(group);
    });

  const addParty = () =>
    update((d) => {
      const group = intakePartyGroup(d.intake.parties.length + 1, d.caseType);
      group.slots = uniqueSlotKeys(group.slots, takenKeys(d.intake));
      d.intake.parties.push(group);
    });

  const addPartyDoc = (index: number) =>
    update((d) => {
      const party = d.intake.parties[index];
      if (!party) return;
      const [doc] = uniqueSlotKeys(
        [intakeOtherPartyDoc(party.n, party.slots.length + 1)],
        takenKeys(d.intake),
      );
      party.slots.push(doc);
    });

  /* Supporting documents are a panel of their own, so they get their own drop target. */
  const supportingKeys = intake.supporting.filter((s) => !s.file).map((s) => s.key);
  const supporting = useDropTarget({
    onFiles: (dropped) => dropIntoKeys(supportingKeys, dropped),
  });

  const previewSlot = previewKey ? findIntakeSlot(intake, previewKey) : undefined;
  const previewFile = previewSlot?.file ?? null;

  /*
   * What the confirm dialog says. Only the copy is derived during render — the action
   * itself is resolved from `pending` when the person confirms, so no handler (and no
   * ref those handlers read) is captured in a render-time closure.
   */
  const confirmCopy = React.useMemo(() => {
    if (!pending) return null;
    if (pending.kind === "slot") {
      const slot = findIntakeSlot(intake, pending.key);
      return {
        name: slot?.label ?? "This document",
        title: `Remove ${slot?.label ?? "this document"}?`,
        description: t("uploadSection_theFileIsRemovedFromThis"),
      };
    }
    const group =
      pending.kind === "cheque"
        ? intake.cheques[pending.index]
        : pending.kind === "notice"
          ? intake.notices[pending.index]
          : intake.parties[pending.index];
    const name =
      pending.kind === "cheque"
        ? `${pss ? "failed debit" : "cheque"} ${group?.n}`
        : pending.kind === "notice"
          ? `demand notice ${group?.n}`
          : `party ${group?.n}`;
    const files = group?.slots.filter((s) => s.file).length ?? 0;
    const documents =
      files > 0
        ? `the ${files} document${files === 1 ? "" : "s"} added for them`
        : "their document slots";
    return {
      name: name.charAt(0).toUpperCase() + name.slice(1),
      title: `Remove ${name}?`,
      description:
        pending.kind === "party"
          ? `This removes complainant ${group?.n}, their details and ${documents} from this filing.`
          : files > 0
            ? `This removes the ${files} document${files === 1 ? "" : "s"} added for it from this filing.`
            : t("uploadSection_thisRemovesItAndItsDocument"),
    };
  }, [pending, intake, pss, t]);

  const runPending = () => {
    if (!pending) return;
    if (pending.kind === "slot") deleteFile(pending.key);
    else if (confirmCopy) removeCard(pending.kind, pending.index, confirmCopy.name);
    setPending(null);
  };

  return (
    <div
      className="flex min-h-[calc(100vh-3.5rem)] flex-1 flex-col"
      /* A file dropped between the cards would otherwise be opened by the browser,
         throwing away the draft. Swallow those drops. */
      onDragOver={(e) => {
        if (dragCarriesFiles(e.dataTransfer)) e.preventDefault();
      }}
      onDrop={(e) => {
        if (dragCarriesFiles(e.dataTransfer)) e.preventDefault();
      }}
    >
      {input}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <FilingMain width="narrow">
        {/* In a correction round this section is a record of the filed documents, not an
            intake — so the invitation and the drag hint stand down (v3.2 sanity pass). */}
        {/* Header and hint are one block: the hint is a footnote to the invitation
            above it, not a section of its own. */}
        <div className="flex flex-col gap-2">
          <FilingPageHeader
            eyebrow={t("uploadSection_documents")}
            title={
              inCorrection
                ? t("uploadSection_caseDocuments")
                : t("uploadSection_addYourCaseDocuments")
            }
            description={
              inCorrection
                ? t("uploadSection_theDocumentsFiledWithTheComplaint")
                : t(copy.description)
            }
          />

          {/*
           * Nothing on this screen counts documents any more.
           *
           * A progress bar reading "0 of 7 required documents added · 7 to go" said the
           * step was a checklist that had to be cleared, and the footer repeated it as a
           * warning. Neither was true: every one of these can be added later, and the
           * screen's own Continue never blocked on them. What is left is the affordance
           * people actually miss — that a file can be dropped straight onto a card.
           */}
          {inCorrection ? null : (
            <p className="text-body-compact text-muted-foreground pointer-coarse:hidden">
              {t("uploadSection_dragFilesOntoACardOr")}
            </p>
          )}
        </div>

        {pickError ? (
          <SectionNotice
            variant="destructive"
            announce="assertive"
            title={t("uploadSection_thatFileWasntAdded")}
            onDismiss={() => setPickError(null)}
          >
            {pickError}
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

        <div className="flex flex-col gap-8">
          {/* ── The cheques ── */}
          {intake.cheques.length > 0 ? (
            <section className="flex flex-col gap-4">
              <h2 className="text-caption font-semibold text-muted-foreground">
                {t(copy.instruments)}
              </h2>

              {intake.cheques.map((cheque, index) => (
                <DocumentCard
                  key={cheque.slots[0]?.key ?? `cheque-${index}`}
                  icon={CreditCardIcon}
                  title={t(copy.instrumentN, { n: String(cheque.n) })}
                  slots={cheque.slots}
                  onRemove={
                    intake.cheques.length > 1 && !inCorrection
                      ? () => setPending({ kind: "cheque", index })
                      : undefined
                  }
                  removeLabel={t(copy.removeInstrumentN, { n: String(cheque.n) })}
                  onChoose={chooseFile}
                  onPreview={setPreviewKey}
                  onDelete={(key) => setPending({ kind: "slot", key })}
                  onDropFiles={dropIntoKeys}
                />
              ))}

              {inCorrection ? null : (
                <Button type="button" variant="outline" className="w-fit" onClick={addCheque}>
                  <PlusIcon data-icon="inline-start" aria-hidden />
                  {t(copy.addInstrument)}
                </Button>
              )}
            </section>
          ) : null}

          {/* ── The demand notices — counted apart from the cheques: one notice often
              covers several cheques (`DCM-3`…`DCM-6`). ── */}
          {intake.notices.length > 0 ? (
            <section className="flex flex-col gap-4">
              <h2 className="text-caption font-semibold text-muted-foreground">
                {t("uploadSection_theDemandNotices")}
              </h2>

              {intake.notices.map((notice, index) => (
                <DocumentCard
                  key={notice.slots[0]?.key ?? `notice-${index}`}
                  icon={MailIcon}
                  title={t("uploadSection_demandNoticeN", { n: String(notice.n) })}
                  slots={notice.slots}
                  onRemove={
                    intake.notices.length > 1 && !inCorrection
                      ? () => setPending({ kind: "notice", index })
                      : undefined
                  }
                  removeLabel={t("uploadSection_removeDemandNoticeN", { n: String(notice.n) })}
                  onChoose={chooseFile}
                  onPreview={setPreviewKey}
                  onDelete={(key) => setPending({ kind: "slot", key })}
                  onDropFiles={dropIntoKeys}
                />
              ))}

              {inCorrection ? null : (
                <Button type="button" variant="outline" className="w-fit" onClick={addNotice}>
                  <PlusIcon data-icon="inline-start" aria-hidden />
                  {t("uploadSection_addAnotherDemandNotice")}
                </Button>
              )}
            </section>
          ) : null}

          {/* ── The parties ── */}
          {intake.parties.length > 0 ? (
            <section className="flex flex-col gap-4">
              <h2 className="text-caption font-semibold text-muted-foreground">
                {t("uploadSection_theParties")}
              </h2>

              {intake.parties.map((party, index) => (
                <DocumentCard
                  key={party.slots[0]?.key ?? `party-${index}`}
                  icon={UserIcon}
                  title={t("uploadSection_partyNDetails", { n: String(party.n) })}
                  slots={party.slots}
                  onRemove={
                    intake.parties.length > 1 && !inCorrection
                      ? () => setPending({ kind: "party", index })
                      : undefined
                  }
                  removeLabel={t("uploadSection_removePartyN", { n: String(party.n) })}
                  onChoose={chooseFile}
                  onPreview={setPreviewKey}
                  onDelete={(key) => setPending({ kind: "slot", key })}
                  onDropFiles={dropIntoKeys}
                  optionalFooter={
                    <Button
                      type="button"
                      variant="outline"
                      className="w-fit"
                      onClick={() => addPartyDoc(index)}
                    >
                      <PlusIcon data-icon="inline-start" aria-hidden />
                      {t("uploadSection_addOtherDocuments")}
                    </Button>
                  }
                />
              ))}

              {inCorrection ? null : (
                <Button type="button" variant="outline" className="w-fit" onClick={addParty}>
                  <PlusIcon data-icon="inline-start" aria-hidden />
                  {t("uploadSection_addAnotherParty")}
                </Button>
              )}
            </section>
          ) : null}

          {/* ── Supporting ── */}
          {intake.supporting.length > 0 ? (
            <section className="flex flex-col gap-4">
              <h2 className="text-caption font-semibold text-muted-foreground">
                {t(copy.supporting)}
              </h2>

              <Card
                variant="raised"
                {...supporting.dropProps}
                className={cn("transition-shadow", supporting.isOver && "ring-3 ring-focus-ring")}
              >
                <CardContent className="flex flex-col gap-4">
                  {intake.supporting.map((slot) => (
                    <IntakeSlotRow
                      key={slot.key}
                      // A mandate the filer said is not filed is not asked for (`MND-9`).
                      slot={
                        slot.docType === "debit-mandate" && draft.mandate.filed === "no"
                          ? { ...slot, required: false }
                          : slot
                      }
                      onChoose={() => chooseFile(slot.key)}
                      onPreview={() => setPreviewKey(slot.key)}
                      onDelete={() => setPending({ kind: "slot", key: slot.key })}
                      onFiles={(dropped) =>
                        dropIntoKeys(
                          [slot.key, ...supportingKeys.filter((k) => k !== slot.key)],
                          dropped,
                        )
                      }
                    />
                  ))}
                </CardContent>
              </Card>
            </section>
          ) : null}
        </div>
      </FilingMain>

      {/* Back names where it goes: this is the one step whose Back leaves the filing. */}
      <FilingFooter
        backHref={FILINGS_HOME}
        backLabel={t("uploadSection_backToDashboard")}
        continueHref={hrefFor("complainant")}
        continueLabel={t("uploadSection_continueToFiling")}
      />

      <FilePreviewDialog
        file={previewFile}
        label={previewSlot?.label ?? t("uploadSection_thisDocument")}
        onClose={() => setPreviewKey(null)}
        onReplace={() => {
          if (previewKey) chooseFile(previewKey);
        }}
      />

      {/* Removals delete stored files and take them off the case — always ask first. */}
      <ConfirmDialog
        open={!!confirmCopy}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={confirmCopy?.title ?? ""}
        description={confirmCopy?.description}
        onConfirm={runPending}
      />
    </div>
  );
}
