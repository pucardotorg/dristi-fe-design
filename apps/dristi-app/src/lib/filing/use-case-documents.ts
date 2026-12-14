"use client";

/**
 * Keeps the filing's documents on the backend case, for the upload step and the list of
 * documents alike. A file stored on an intake slot or a custom row is also uploaded to
 * the case; clearing or replacing it takes the old copy off, and a changed name or
 * "Natively digital" tick is patched onto the saved copy. The copy in this browser stays —
 * reading and previews use it, and there is no download endpoint.
 *
 * What is sent, as which type and linked to whom, is decided in `case-documents.ts`.
 *
 * A draft without a `caseId` (batch drafts, older drafts) is never sent anywhere.
 */

import * as React from "react";

import { isApiError } from "@/lib/api";
import { isNotIntegratedError } from "@/lib/data/source";

import {
  caseUploadFor,
  findSynced,
  pendingLinks,
  scanEvidenceId,
  targetId,
  type DocumentsDraft,
  type DocumentTarget,
  type PendingLink,
  type SavedIds,
  type UnsavedDocument,
} from "./case-documents";
import { isCorrectionDraft } from "./correction-draft";
import { caseFilingErrorMessage, documentPatch, type CaseDocumentMeta } from "./data/cases-api";
import { getCaseFilingRepository } from "./data";
import {
  discardStoredFile,
  forgetFile,
  getCaseDocumentBlob,
  getFileBlob,
  holdUpload,
  isCaseDocumentRefId,
  rememberCaseDocument,
} from "./files";
import { heldDocumentIds, rivalsInSlot } from "./intake-read";
import { readability } from "./readability";
import { findDocumentRow, findIntakeSlot } from "./selectors";
import { useFiling } from "./store";
import type { FilingDraft, StoredFileRef, SyncedFile } from "./types";

/** The filing store's `update`: a change to the draft, as a recipe. */
export type DraftUpdate = (recipe: (draft: FilingDraft) => void) => void;

export type CaseDocuments = {
  /** Store a chosen file on a target and save it to the case. Resolves to why it failed. */
  attachFile: (target: DocumentTarget, file: File) => Promise<string | null>;
  /** Clear a target's file, here and on the case. */
  clearFile: (target: DocumentTarget) => void;
  /** Forget targets leaving the draft (`discardDocuments`). */
  discard: (targets: DocumentTarget[]) => void;
  /** Change a saved document's name or "Natively digital" tick. */
  updateDetails: (target: DocumentTarget, meta: CaseDocumentMeta) => Promise<void>;
  /** Save these failed files to the case again. */
  retry: (documents: UnsavedDocument[]) => void;
};

function patchSynced(update: DraftUpdate, target: DocumentTarget, recipe: (r: SyncedFile) => void) {
  update((d) => {
    const record = findSynced(d, target);
    if (record) recipe(record);
  });
}

/*
 * Turns per target, kept for the whole page rather than per hook, since one screen can
 * remove what another started uploading. Anything that changes a target's file starts a
 * new run, so work in flight for an older one knows it lost and backs out; a file being
 * chosen holds a pick, so a later choice or a clear wins over it.
 */
const runs = new Map<string, number>();
const picks = new Map<string, number>();

function turn(turns: Map<string, number>, key: string): () => boolean {
  const n = (turns.get(key) ?? 0) + 1;
  turns.set(key, n);
  return () => turns.get(key) === n;
}

function turnKey(draft: Pick<FilingDraft, "id">, target: DocumentTarget): string {
  return `${draft.id}:${targetId(target)}`;
}

/** Start a new run on a target, cancelling its upload and any file still being chosen. */
function nextRun(draft: Pick<FilingDraft, "id">, target: DocumentTarget): () => boolean {
  const key = turnKey(draft, target);
  turn(picks, key);
  return turn(runs, key);
}

/**
 * Everything the case should hold for a saved document — its details and, once known,
 * its participant or notice — so a patch that succeeds leaves nothing earlier still to send.
 */
function fullPatch(draft: DocumentsDraft, target: DocumentTarget, meta?: CaseDocumentMeta) {
  const { caseParticipantId, caseEvidenceId, ...details } = {
    ...caseUploadFor(draft, target)?.meta,
    ...meta,
  };
  // An unknown participant or notice is left alone, not unlinked: it is linked once saved.
  return documentPatch({
    ...details,
    ...(caseParticipantId ? { caseParticipantId } : {}),
    ...(caseEvidenceId ? { caseEvidenceId } : {}),
  });
}

/** Links being sent, by document and owner, so two passes never send one twice. */
const linking = new Set<string>();

/**
 * Link one saved document to its participant or notice, with its details. A failure is
 * reported on the document; trying it again uploads it with the link.
 */
async function linkDocument(latest: () => FilingDraft, update: DraftUpdate, link: PendingLink) {
  const caseId = latest().caseId;
  if (!caseId) return;
  const key = `${link.caseDocumentId}:${link.participantId ?? link.evidenceId}`;
  // A saved document means the case exists; without one there is nothing to link.
  if (!caseId || linking.has(key)) return;
  linking.add(key);
  // Only the copy that was linked: a replaced file goes up with its own link.
  const sameCopy = (r: SyncedFile) => r.caseDocumentId === link.caseDocumentId;
  const meta: CaseDocumentMeta = link.participantId
    ? { caseParticipantId: link.participantId }
    : { caseEvidenceId: link.evidenceId };
  try {
    await getCaseFilingRepository().updateDocument(
      caseId,
      link.caseDocumentId,
      fullPatch(latest(), link.target, meta),
    );
    patchSynced(update, link.target, (r) => {
      if (!sameCopy(r)) return;
      if (link.participantId) r.linkedParticipantId = link.participantId;
      else r.linkedEvidenceId = link.evidenceId;
      r.syncError = undefined;
    });
  } catch (error) {
    patchSynced(update, link.target, (r) => {
      if (sameCopy(r)) r.syncError = caseFilingErrorMessage(error);
    });
  } finally {
    linking.delete(key);
  }
}

/**
 * Link saved documents to their complainants and notices — run after the complainant or
 * demand notice step saves, since a document is often uploaded before what it belongs to
 * is on the case. Each link is its own request, so they go together.
 */
export async function linkSavedDocuments(
  latest: () => FilingDraft,
  update: DraftUpdate,
  saved?: SavedIds,
): Promise<void> {
  await Promise.all(
    pendingLinks(latest(), saved).map((link) => linkDocument(latest, update, link)),
  );
}

/** Take documents off the backend case. A failure leaves the document on the case. */
function removeFromCase(
  caseId: string | undefined,
  records: Array<Pick<SyncedFile, "caseDocumentId">>,
) {
  if (!caseId) return;
  for (const { caseDocumentId } of records) {
    if (!caseDocumentId) continue;
    getCaseFilingRepository()
      .deleteDocument(caseId, caseDocumentId)
      .catch((error) => {
        console.warn("[filing] couldn't remove a document from the case", caseDocumentId, error);
      });
  }
}

/**
 * Forget the files of targets leaving the draft — in this browser and on the case — and
 * cancel their uploads. Call it with the draft before the update that removes or clears
 * them.
 */
export function discardDocuments(draft: DocumentsDraft, targets: DocumentTarget[]): void {
  for (const target of targets) {
    nextRun(draft, target);
    const record = findSynced(draft, target);
    if (!record) continue;
    if (record.file && !isCaseDocumentRefId(record.file.id)) discardStoredFile(record.file.id);
    // A correction never takes a document off the case: the backend opens only the flagged
    // one, and only to be replaced.
    removeFromCase(isCorrectionDraft(draft) ? undefined : draft.caseId, [record]);
  }
}

/** Forget a record's backend document, for when its file is cleared or replaced. */
function clearCaseDocument(record: SyncedFile) {
  record.caseDocumentId = undefined;
  record.syncing = false;
  record.syncError = undefined;
  record.linkedParticipantId = undefined;
  record.linkedEvidenceId = undefined;
  record.correctionReplacement = undefined;
}

/**
 * Point a saved evidence row at its new scan — for a cheque, return memo or notice scan
 * uploaded after its row was saved. A failure is left to the step's next save, which
 * sends the scan again.
 */
function linkScan(caseId: string, evidenceId: string, caseDocumentId: string) {
  getCaseFilingRepository()
    .updateEvidence(caseId, evidenceId, { caseDocumentId })
    .catch((error) => {
      console.warn("[filing] couldn't link a scan to its evidence", evidenceId, error);
    });
}

/**
 * Take the other documents filling this slot off the case, once this one is saved there:
 * two browsers that each uploaded to the slot would otherwise leave both on the case, and
 * both go into the signing copy. The later upload wins. A document one of this browser's
 * own slots holds is never taken; the other browser sees its slot change when it next
 * reads the case.
 */
async function removeRivals(
  caseId: string,
  latest: () => FilingDraft,
  slotKey: string,
  keepId: string,
) {
  const cases = getCaseFilingRepository();
  try {
    const [read, documents] = await Promise.all([
      cases.getCase(caseId),
      cases.listDocuments(caseId),
    ]);
    const intake = latest().intake;
    const held = heldDocumentIds(intake);
    for (const id of rivalsInSlot(read, documents, intake, slotKey, keepId)) {
      if (held.has(id)) continue;
      await cases.deleteDocument(caseId, id).catch((error: unknown) => {
        // Already gone: another browser took it off first.
        if (!(isApiError(error) && error.status === 404)) throw error;
      });
    }
  } catch (error) {
    if (isNotIntegratedError(error)) return;
    console.warn("[filing] couldn't take the slot's older document off the case", slotKey, error);
  }
}

export function useCaseDocuments(): CaseDocuments {
  const { draft, update, latest } = useFiling();
  const caseId = draft.caseId;

  const patch = React.useCallback(
    (target: DocumentTarget, recipe: (record: SyncedFile) => void) =>
      patchSynced(update, target, recipe),
    [update],
  );

  /** Save a stored file to the case; a copy saved after the target moved on is taken off. */
  const upload = React.useCallback(
    async (target: DocumentTarget, ref: StoredFileRef, blob: Blob, meta?: CaseDocumentMeta) => {
      const plan = caseUploadFor(latest(), target);
      if (!caseId || !plan) return;
      const isCurrent = nextRun(latest(), target);
      // Still this file on the target, whichever screen changed it meanwhile.
      const stillHere = () => isCurrent() && findSynced(latest(), target)?.file?.id === ref.id;
      patch(target, (r) => {
        r.syncing = true;
        r.syncError = undefined;
      });
      const sent = { ...plan.meta, ...meta };
      try {
        const saved = await getCaseFilingRepository().uploadDocument(
          caseId,
          blob,
          ref.name,
          plan.documentType,
          sent,
        );
        if (!stillHere()) {
          removeFromCase(caseId, [saved]);
          return;
        }
        // What was just sent is the case's copy: showing it needs no download.
        rememberCaseDocument({ caseId, caseDocumentId: saved.caseDocumentId }, blob);
        patch(target, (r) => {
          r.syncing = false;
          r.caseDocumentId = saved.caseDocumentId;
          r.linkedParticipantId = sent.caseParticipantId;
          r.linkedEvidenceId = sent.caseEvidenceId;
        });
        // The complainant or notice may have been saved while this was uploading — read
        // from the store, which stays current after this step has closed.
        const now = caseUploadFor(latest(), target)?.meta;
        const { caseDocumentId } = saved;
        if (now?.caseParticipantId && now.caseParticipantId !== sent.caseParticipantId) {
          const link = { target, caseDocumentId, participantId: now.caseParticipantId };
          void linkDocument(latest, update, link);
        }
        if (now?.caseEvidenceId && now.caseEvidenceId !== sent.caseEvidenceId) {
          const link = { target, caseDocumentId, evidenceId: now.caseEvidenceId };
          void linkDocument(latest, update, link);
        }
        const scanOf = target.kind === "slot" ? scanEvidenceId(latest(), target.key) : undefined;
        if (scanOf) linkScan(caseId, scanOf, caseDocumentId);
        if (target.kind === "slot") void removeRivals(caseId, latest, target.key, caseDocumentId);
      } catch (error) {
        if (!stillHere()) return;
        patch(target, (r) => {
          r.syncing = false;
          r.syncError = caseFilingErrorMessage(error);
        });
      }
    },
    [caseId, latest, patch, update],
  );

  const discard = React.useCallback(
    (targets: DocumentTarget[]) => discardDocuments(latest(), targets),
    [latest],
  );

  const attachFile = React.useCallback(
    async (target: DocumentTarget, file: File): Promise<string | null> => {
      // A pick, not a run: until this file is read, the one on the target stays — and
      // keeps uploading. The file is held in memory only, and sent to the case.
      const isLatestPick = turn(picks, turnKey(latest(), target));
      const ref = holdUpload(file);
      // A slot's file is checked at intake; a custom row's is checked here.
      const quality = target.kind === "row" ? await readability(file) : null;
      if (!isLatestPick()) {
        forgetFile(ref.id);
        return null;
      }
      if (isCorrectionDraft(latest())) {
        // A correction replaces the flagged document on the case itself, from the screen's
        // commit (`replaceDocument`). Taking the old one off and uploading a new one — what
        // follows for any other draft — is refused outside the flagged scope, so here the chosen
        // file is only held on the slot, which keeps the id of the document it will replace.
        const previous = findSynced(latest(), target)?.file;
        if (previous && !isCaseDocumentRefId(previous.id) && previous.id !== ref.id) {
          discardStoredFile(previous.id);
        }
        patchSynced(update, target, (record) => {
          record.file = ref;
          record.syncError = undefined;
        });
        return null;
      }
      discard([target]);
      update((d) => {
        const record = findSynced(d, target);
        if (!record) return;
        record.file = ref;
        clearCaseDocument(record);
        if (target.kind === "row") {
          const row = findDocumentRow(d.documents, target.id);
          if (row) row.quality = quality;
        } else {
          // A slot keeps it as `poor`, which its list row reads (`buildDocumentGroups`).
          const slot = findIntakeSlot(d.intake, target.key);
          if (slot) slot.poor = quality === "bad";
        }
      });
      void upload(target, ref, file);
      return null;
    },
    [latest, discard, update, upload],
  );

  const clearFile = React.useCallback(
    (target: DocumentTarget) => {
      discard([target]);
      update((d) => {
        const record = findSynced(d, target);
        if (!record) return;
        record.file = null;
        clearCaseDocument(record);
        if (target.kind === "row") {
          const row = findDocumentRow(d.documents, target.id);
          if (row) row.quality = null;
        } else {
          const slot = findIntakeSlot(d.intake, target.key);
          if (slot) slot.poor = undefined;
        }
      });
    },
    [discard, update],
  );

  /**
   * Save a target's file to the case again, replacing any saved copy: from the copy in this
   * browser, or from the case's own copy when the file was read back from the case (another
   * browser uploaded it). `meta` carries a change not yet in the draft.
   */
  const resave = React.useCallback(
    async (target: DocumentTarget, meta?: CaseDocumentMeta) => {
      const held = findSynced(latest(), target);
      const ref = held?.file;
      if (!caseId || !ref) return;
      const savedId = held.caseDocumentId;
      const blob =
        (await getFileBlob(ref.id)) ??
        (savedId
          ? // Unreadable for now: left as it is, the same as a file the case no longer has.
            await getCaseDocumentBlob({ caseId, caseDocumentId: savedId }).catch(() => null)
          : null);
      const record = findSynced(latest(), target);
      if (!blob || !record || record.file?.id !== ref.id) return;
      nextRun(latest(), target);
      removeFromCase(caseId, [record]);
      patch(target, clearCaseDocument);
      void upload(target, ref, blob, meta);
    },
    [caseId, latest, patch, upload],
  );

  /**
   * `meta` carries the change, which may not be in the draft yet. A copy still uploading
   * went up with the old value, so it is uploaded again; a failed one picks the change up
   * when it is tried again. The whole of the document's details go, so a success also
   * settles an earlier failed change.
   */
  const updateDetails = React.useCallback(
    async (target: DocumentTarget, meta: CaseDocumentMeta) => {
      const record = findSynced(latest(), target);
      if (!caseId || !record?.file) return;
      if (record.syncing) {
        void resave(target, meta);
        return;
      }
      const { caseDocumentId } = record;
      if (!caseDocumentId) return;
      const sent = fullPatch(latest(), target, meta);
      try {
        await getCaseFilingRepository().updateDocument(caseId, caseDocumentId, sent);
        patch(target, (r) => {
          if (r.caseDocumentId !== caseDocumentId) return;
          r.syncError = undefined;
          if (sent.case_participant_id) r.linkedParticipantId = sent.case_participant_id;
          if (sent.case_evidence_id) r.linkedEvidenceId = sent.case_evidence_id;
        });
      } catch (error) {
        patch(target, (r) => {
          if (r.caseDocumentId === caseDocumentId) r.syncError = caseFilingErrorMessage(error);
        });
      }
    },
    [caseId, latest, patch, resave],
  );

  const retry = React.useCallback(
    (documents: UnsavedDocument[]) => {
      for (const { target } of documents) void resave(target);
    },
    [resave],
  );

  return { attachFile, clearFile, discard, updateDetails, retry };
}
