/**
 * The upload checklist read back from the backend case, for a browser that does not hold
 * it: another device, or after site data was cleared. The files are on the case already;
 * only which slot each one fills was kept here. This puts each document back in its slot.
 *
 * Where a document goes is read from the case, the inverse of `case-documents.ts`:
 *
 *   - Cheque `i`: the scans its `CHEQUE` and `RETURN_MEMO` rows point at.
 *   - Demand notice `i`: the scan its row points at, and the papers linked to that row
 *     (proof of dispatch, proof of delivery, reply).
 *   - Party `i` (complainant `i`): the documents linked to them (identity proof, PoA,
 *     vakalatnama), and their PoA holder's identity proof, linked to the PoA holder.
 *   - Supporting: a proof of transaction linked to nothing.
 *
 * The case wins: a slot naming a document the case no longer has (replaced or removed in
 * another browser) is emptied and filled from the case. A slot holding a document that is
 * still on the case is left as it is, and so is a file still uploading or one that failed,
 * which is not on the case yet. "Other" documents a party added are not linked to anyone on the case, so they
 * cannot be placed and are left out. Only the file's name and size come back: the bytes
 * stay on the backend, so the slot's preview says the file is not in this browser.
 */

import { intakeChequeGroup, intakeNoticeGroup, intakePartyGroup, uniqueSlotKeys } from "./blank";
import { chequePairs } from "./case-details-read";
import {
  caseDocumentType,
  type CaseDocumentRead,
  type CaseRead,
  type EvidenceRead,
} from "./data/cases-api";
import { intakeSlots } from "./selectors";
import type {
  FilingDraft,
  Intake,
  IntakeDocType,
  IntakeGroup,
  IntakeSlot,
  StoredFileRef,
  SyncedFile,
} from "./types";

/** The prefix of a slot's file id when the file is on the case, not in this browser. */
export const CASE_FILE_PREFIX = "case-document:";

/** A document saved on the backend case: its file is read from there. */
export type CaseFileSource = { caseId: string; caseDocumentId: string };

/**
 * Where the draft keeps `fileId` saved on the case, if it does: the slot or list row holding
 * that file, once it is on the case. A file read back from the case names its document.
 */
export function caseFileSource(draft: FilingDraft, fileId: string): CaseFileSource | null {
  const caseId = draft.caseId;
  if (!caseId) return null;
  const records: SyncedFile[] = [
    ...intakeSlots(draft.intake),
    ...draft.documents.flatMap((group) => group.docs),
  ];
  const caseDocumentId =
    records.find((r) => r.file?.id === fileId && r.caseDocumentId)?.caseDocumentId ??
    (fileId.startsWith(CASE_FILE_PREFIX) ? fileId.slice(CASE_FILE_PREFIX.length) : undefined);
  return caseDocumentId ? { caseId, caseDocumentId } : null;
}

const MIME_BY_EXT: Record<string, string> = {
  PDF: "application/pdf",
  JPG: "image/jpeg",
  JPEG: "image/jpeg",
  PNG: "image/png",
  WEBP: "image/webp",
  HEIC: "image/heic",
};

/** A slot's file reference for a document whose bytes are on the case. */
export function caseFileRef(doc: CaseDocumentRead): StoredFileRef {
  const ext = doc.file_name.includes(".")
    ? (doc.file_name.split(".").pop() ?? "").toUpperCase()
    : "";
  return {
    id: `${CASE_FILE_PREFIX}${doc.case_document_id}`,
    name: doc.file_name,
    size: doc.file_size,
    type: MIME_BY_EXT[ext] ?? "",
    ext,
  };
}

const PARTY_DOC_TYPES: ReadonlySet<IntakeDocType> = new Set(["id-proof", "poa", "vakalatnama"]);
const NOTICE_PAPER_TYPES: ReadonlySet<IntakeDocType> = new Set([
  "dispatch-proof",
  "delivery-proof",
  "notice-reply",
]);

function ordered<T extends { ordinal: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.ordinal - b.ordinal);
}

export type IntakeReadOptions = {
  /**
   * The case document ids this browser's slots held when the read started. A slot whose
   * document is missing from the read is cleared only if it held it then: one that finished
   * uploading during the read is newer than the read, not gone. Unset, every missing one is
   * cleared.
   */
  heldAtRead?: ReadonlySet<string>;
};

/** The case document ids the checklist's slots hold. */
export function heldDocumentIds(intake: Intake): Set<string> {
  return new Set(intakeSlots(intake).flatMap((s) => s.caseDocumentId ?? []));
}

/** Empty a slot whose document has gone from the case: its upload, link and reading. */
function clearSlot(slot: IntakeSlot) {
  slot.file = null;
  delete slot.caseDocumentId;
  delete slot.syncing;
  delete slot.syncError;
  delete slot.linkedParticipantId;
  delete slot.linkedEvidenceId;
  delete slot.extract;
  delete slot.poor;
}

export function intakeFromCase(
  read: CaseRead,
  documents: CaseDocumentRead[],
  local: Intake,
  options: IntakeReadOptions = {},
): Intake {
  const intake = structuredClone(local);
  const byId = new Map(documents.map((d) => [d.case_document_id, d]));
  // The case wins: a slot naming a document the case no longer has (replaced or removed in
  // another browser) is emptied, then filled from the case below. A file still uploading,
  // or one that failed, has no case document yet and stays.
  for (const slot of intakeSlots(intake)) {
    const id = slot.caseDocumentId;
    if (!id || byId.has(id)) continue;
    if (options.heldAtRead && !options.heldAtRead.has(id)) continue;
    clearSlot(slot);
  }
  // A document is placed once: in the slot this browser already gave it, or the first here.
  const placed = new Set(intakeSlots(intake).flatMap((s) => s.caseDocumentId ?? []));
  const scans = new Set(read.evidence.flatMap((e) => e.case_document_id ?? []));

  const cheques = chequePairs(read);
  const notices = ordered(read.evidence.filter((e) => e.evidence_type === "LEGAL_DEMAND_NOTICE"));
  const complainants = ordered(read.participants.filter((p) => p.role === "COMPLAINANT"));

  // The case may hold more than this browser's checklist has room for.
  const taken = new Set(intakeSlots(intake).map((s) => s.key));
  const grow = (groups: IntakeGroup[], count: number, make: (n: number) => IntakeGroup) => {
    // A checklist with no groups of a kind (a bulk setup) is left alone.
    if (groups.length === 0) return;
    while (groups.length < count) {
      const group = make(groups.length + 1);
      group.slots = uniqueSlotKeys(group.slots, taken);
      groups.push(group);
    }
  };
  grow(intake.cheques, cheques.length, intakeChequeGroup);
  grow(intake.notices, notices.length, intakeNoticeGroup);
  grow(intake.parties, complainants.length, intakePartyGroup);

  const fill = (
    slot: IntakeSlot,
    doc: CaseDocumentRead | undefined,
    link: Pick<IntakeSlot, "linkedParticipantId" | "linkedEvidenceId"> = {},
  ) => {
    if (!doc || slot.file || slot.caseDocumentId || placed.has(doc.case_document_id)) return;
    placed.add(doc.case_document_id);
    Object.assign(slot, { file: caseFileRef(doc), caseDocumentId: doc.case_document_id, ...link });
  };
  const scanOf = (row: EvidenceRead | undefined) =>
    row?.case_document_id ? byId.get(row.case_document_id) : undefined;
  const linked = (slot: IntakeSlot, match: (d: CaseDocumentRead) => boolean) =>
    documents.find(
      (d) =>
        !placed.has(d.case_document_id) &&
        d.document_type === caseDocumentType(slot.docType) &&
        match(d),
    );
  // A scan no row points at yet belongs to no particular cheque or notice, so it is placed
  // only where the checklist has a single slot of its kind.
  const loneScan = (slot: IntakeSlot) =>
    onlySlotOfItsKind(intake, slot) ? linked(slot, (d) => isUnlinked(d, scans)) : undefined;

  intake.cheques.forEach((group, i) => {
    for (const slot of group.slots) {
      if (slot.docType === "cheque-front") {
        fill(slot, scanOf(cheques[i]?.cheque) ?? loneScan(slot));
      }
      if (slot.docType === "return-memo") fill(slot, scanOf(cheques[i]?.memo) ?? loneScan(slot));
    }
  });

  intake.notices.forEach((group, i) => {
    const notice = notices[i];
    if (!notice) return;
    for (const slot of group.slots) {
      if (slot.docType === "demand-notice") fill(slot, scanOf(notice) ?? loneScan(slot));
      if (NOTICE_PAPER_TYPES.has(slot.docType)) {
        const doc = linked(slot, (d) => d.case_evidence_id === notice.case_evidence_id);
        fill(slot, doc, { linkedEvidenceId: notice.case_evidence_id });
      }
    }
  });

  intake.parties.forEach((group, i) => {
    const complainant = complainants[i];
    if (!complainant) return;
    const holder = read.poa_mandates.find(
      (m) => m.represented_participant_id === complainant.case_participant_id,
    )?.poa_participant_id;
    for (const slot of group.slots) {
      const owner =
        slot.docType === "poa-holder-id-proof"
          ? holder
          : PARTY_DOC_TYPES.has(slot.docType)
            ? complainant.case_participant_id
            : undefined;
      if (!owner) continue;
      fill(
        slot,
        linked(slot, (d) => d.case_participant_id === owner),
        { linkedParticipantId: owner },
      );
    }
  });

  for (const slot of intake.supporting) {
    fill(
      slot,
      linked(slot, (d) => isUnlinked(d, scans)),
    );
  }

  return intake;
}

/** Linked to no party and no notice, and no evidence row's scan. */
function isUnlinked(doc: CaseDocumentRead, scans: ReadonlySet<string>): boolean {
  return !doc.case_participant_id && !doc.case_evidence_id && !scans.has(doc.case_document_id);
}

function onlySlotOfItsKind(intake: Intake, slot: IntakeSlot): boolean {
  return intakeSlots(intake).filter((s) => s.docType === slot.docType).length === 1;
}

/**
 * The other documents on the case that fill the same slot as `keepId`, which a later upload
 * replaces: two browsers that each uploaded to one slot leave one document there, not two.
 *
 * Read the way `intakeFromCase` places them: a party's document by its type and the party it
 * is linked to; a notice paper by its type and notice; a scan by the row of its cheque or
 * notice; and a scan or supporting document no row points at only where the checklist has a
 * single slot of its kind, so another cheque's scan is never taken for this one's.
 */
export function rivalsInSlot(
  read: CaseRead,
  documents: CaseDocumentRead[],
  intake: Intake,
  slotKey: string,
  keepId: string,
): string[] {
  const scans = new Set(read.evidence.flatMap((e) => e.case_document_id ?? []));
  const groupOf = (groups: IntakeGroup[]) =>
    groups.findIndex((g) => g.slots.some((s) => s.key === slotKey));
  const slot = intakeSlots(intake).find((s) => s.key === slotKey);
  if (!slot) return [];
  const type = caseDocumentType(slot.docType);
  const others = documents.filter((d) => d.case_document_id !== keepId && d.document_type === type);
  const ids = (docs: CaseDocumentRead[]) => docs.map((d) => d.case_document_id);
  const unlinkedHere = () =>
    onlySlotOfItsKind(intake, slot) ? others.filter((d) => isUnlinked(d, scans)) : [];
  // What the slot's row points at, when that is another document.
  const rowScan = (row: EvidenceRead | undefined) =>
    row?.case_document_id && row.case_document_id !== keepId
      ? others.filter((d) => d.case_document_id === row.case_document_id)
      : [];

  const cheque = groupOf(intake.cheques);
  if (cheque >= 0) {
    const pair = chequePairs(read)[cheque];
    const row = slot.docType === "cheque-front" ? pair?.cheque : pair?.memo;
    return ids([...rowScan(row), ...unlinkedHere()]);
  }
  const noticeIndex = groupOf(intake.notices);
  if (noticeIndex >= 0) {
    const notices = ordered(read.evidence.filter((e) => e.evidence_type === "LEGAL_DEMAND_NOTICE"));
    const notice = notices[noticeIndex];
    if (slot.docType === "demand-notice") return ids([...rowScan(notice), ...unlinkedHere()]);
    if (!notice || !NOTICE_PAPER_TYPES.has(slot.docType)) return [];
    return ids(others.filter((d) => d.case_evidence_id === notice.case_evidence_id));
  }
  const party = groupOf(intake.parties);
  if (party >= 0) {
    const complainant = ordered(read.participants.filter((p) => p.role === "COMPLAINANT"))[party];
    if (!complainant) return [];
    const owner =
      slot.docType === "poa-holder-id-proof"
        ? read.poa_mandates.find(
            (m) => m.represented_participant_id === complainant.case_participant_id,
          )?.poa_participant_id
        : PARTY_DOC_TYPES.has(slot.docType)
          ? complainant.case_participant_id
          : undefined;
    return owner ? ids(others.filter((d) => d.case_participant_id === owner)) : [];
  }
  return ids(unlinkedHere());
}
