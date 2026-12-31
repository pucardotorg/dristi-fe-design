/**
 * Documents in a correction round: putting the case's documents on the form's slots, and
 * finding the slot a flagged document sits in.
 *
 * The case read carries no document list, and a document is tied to its place in three
 * different ways — a cheque, return memo or notice scan by the evidence row that points at it;
 * a complainant's identity proof or vakalatnama by the participant it is linked to; a notice's
 * dispatch, delivery and reply papers by the notice's evidence row they are linked to. The
 * ownership rules are the ones the upload path uses (`case-documents.ts`), read the other way
 * round. Pure, so it is tested without the screen.
 */

import { NOTICE_PAPER_TYPES, PARTY_DOC_TYPES } from "./case-documents";
import { caseDocumentType, type CaseDocumentRead } from "./data/cases-api";
import { caseDocumentRefId } from "./files";
import { intakeSlots } from "./selectors";
import type { FilingDraft, IntakeSlot, StoredFileRef } from "./types";

const MIME_BY_EXTENSION: Record<string, string> = {
  PDF: "application/pdf",
  JPG: "image/jpeg",
  JPEG: "image/jpeg",
  PNG: "image/png",
  WEBP: "image/webp",
  HEIC: "image/heic",
};

/**
 * The file a slot shows for a document the case holds. It is not a stored upload — nothing is
 * in this browser — but it carries the name and size the slot displays, and an id (`caseDocumentRefId`)
 * that names "the file scrutiny saw" until the filer replaces it with one of their own.
 */
export function caseDocumentFile(document: CaseDocumentRead): StoredFileRef {
  const dot = document.fileName.lastIndexOf(".");
  const ext = dot >= 0 ? document.fileName.slice(dot + 1).toUpperCase() : "";
  return {
    id: caseDocumentRefId(document.caseDocumentId),
    name: document.fileName,
    size: document.fileSize,
    type: MIME_BY_EXTENSION[ext] ?? "",
    ext,
  };
}

/** Put a case document on its slot: its id, its file, and what it is linked to. */
function hold(slot: IntakeSlot, document: CaseDocumentRead): void {
  slot.caseDocumentId = document.caseDocumentId;
  slot.file = caseDocumentFile(document);
  // Recorded as linked, or the next party or notice save would link it again.
  if (document.caseParticipantId) slot.linkedParticipantId = document.caseParticipantId;
  if (document.caseEvidenceId) slot.linkedEvidenceId = document.caseEvidenceId;
}

/**
 * Put the case's documents on a hydrated draft's slots. A cheque, memo or notice scan is
 * already pointed at by its evidence row, so it is only given its file; a complainant's
 * documents and a notice's papers are found by type and owner.
 */
export function linkDocumentSlots(documents: CaseDocumentRead[], draft: FilingDraft): void {
  const byId = new Map(documents.map((d) => [d.caseDocumentId, d]));
  for (const slot of intakeSlots(draft.intake)) {
    const document = slot.caseDocumentId ? byId.get(slot.caseDocumentId) : undefined;
    if (document) hold(slot, document);
  }

  draft.complainants.forEach((complainant, index) => {
    const own = complainant.caseParticipantIds?.[0];
    // A PoA holder left on the draft after "no PoA" is revoked on the case; nothing is theirs.
    const holder =
      complainant.poa === "yes" ? complainant.savedPoaHolder?.participantId : undefined;
    for (const slot of draft.intake.parties[index]?.slots ?? []) {
      if (!PARTY_DOC_TYPES.has(slot.docType)) continue;
      const owner = slot.docType === "poa-holder-id-proof" ? holder : own;
      const type = caseDocumentType(slot.docType);
      const document = owner
        ? documents.find((d) => d.caseParticipantId === owner && d.documentType === type)
        : undefined;
      if (document) hold(slot, document);
    }
  });

  draft.notices.forEach((notice, index) => {
    const evidenceId = notice.noticeEvidenceId;
    for (const slot of draft.intake.notices[index]?.slots ?? []) {
      if (!NOTICE_PAPER_TYPES.has(slot.docType)) continue;
      const type = caseDocumentType(slot.docType);
      const document = evidenceId
        ? documents.find((d) => d.caseEvidenceId === evidenceId && d.documentType === type)
        : undefined;
      if (document) hold(slot, document);
    }
  });
}

/**
 * The slot a flagged document sits in. The flag points at the document as scrutiny saw it,
 * so once the filer has replaced it the slot holds a newer one: it is found by the document
 * it was flagged as (`correctionReplacement`, kept in this browser) as well as by the one it
 * holds. `replacedWithId` is the case's own record of the replacement (the flag's answer), so
 * the slot is still found when the browser's copy is gone.
 */
export function slotForFlaggedDocument(
  draft: FilingDraft,
  flaggedDocumentId: string,
  replacedWithId?: string | null,
): IntakeSlot | undefined {
  return intakeSlots(draft.intake).find(
    (slot) =>
      slot.caseDocumentId === flaggedDocumentId ||
      slot.correctionReplacement?.flaggedDocumentId === flaggedDocumentId ||
      (!!replacedWithId && slot.caseDocumentId === replacedWithId),
  );
}
