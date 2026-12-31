/**
 * Persist one corrected field to the backend case, from the draft the correction screen
 * edited. Reuses the filing form's own evidence and party builders, so the whole row (or party)
 * is sent, not just the one key, and the backend resolves the flag on the change. The draft
 * carries the evidence and participant ids seeded when it was hydrated from the case.
 */

import { chequeEvidenceInfo, demandNoticeEvidenceInfo, returnMemoEvidenceInfo } from "./evidence";
import { slotForFlaggedDocument } from "./correction-documents";
import { accusedRowForOrdinal, parseFieldRef } from "./correction-targets";
import { adrPrayerDetails, jurisdictionDetails } from "./details";
import { caseFilingErrorMessage, isCaseSubmitted, type PartyRole } from "./data/cases-api";
export { caseFilingErrorMessage, isCaseSubmitted };
export type { PartyRole };
import type { CaseFilingRepository } from "./data/repository";
import { isCaseDocumentRefId } from "./files";
import {
  accusedBodies,
  complainantBodies,
  patchFor,
  poaHolderBody,
  poaHolderPatch,
  witnessBodies,
  type AnyPartyInput,
  type PoaHolderBody,
} from "./parties";
import { addressFilled } from "./selectors";
import type { FilingDraft } from "./types";

type SaveApi = Pick<CaseFilingRepository, "updateEvidence" | "updateParticipant" | "saveDetails">;

/**
 * Told when a party was written to the case, so the caller can record on the draft what the
 * case now holds (without that the next write would still compare against the body from before
 * this one, and the form's own autosave would send the same party again) and know which flagged
 * party the write answered.
 *
 * `record` is the backend's own index for the party (`LIT[0]`, `ACC[1]`) — what a flag's ref
 * carries; `row` is where the party sits in the draft's list for its `role`.
 */
export type PartySaved = (written: {
  section: "LIT" | "ACC" | "WIT";
  record: number;
  role: PartyRole;
  row: number;
  savedBody: string;
}) => void;

/** The body a party was last saved as — JSON this module's builders wrote, so its shape holds. */
function savedBody(json: string | undefined): AnyPartyInput | undefined {
  return json ? (JSON.parse(json) as AnyPartyInput) : undefined;
}

/**
 * Write one party whole (`PATCH …/case-participants/{id}`). Sent only when it differs from what
 * the case holds — an unchanged write would answer the party's other flags as corrected for
 * nothing. Returns whether it was sent.
 */
async function writeParty(
  api: Pick<CaseFilingRepository, "updateParticipant">,
  caseId: string,
  onPartySaved: PartySaved | undefined,
  party: {
    section: "LIT" | "ACC" | "WIT";
    record: number;
    role: PartyRole;
    row: number;
    participantId: string | undefined;
    body: AnyPartyInput | undefined;
    savedJson: string | undefined;
  },
): Promise<boolean> {
  const { participantId, body, savedJson } = party;
  if (!participantId || !body) return false;
  const json = JSON.stringify(body);
  if (json === savedJson) return false;
  await api.updateParticipant(caseId, participantId, patchFor(body, savedBody(savedJson)));
  onPartySaved?.({
    section: party.section,
    record: party.record,
    role: party.role,
    row: party.row,
    savedBody: json,
  });
  return true;
}

/**
 * Save the field a flag `ref` names, as the draft now holds it. Returns whether a save was
 * issued (false when the field has no editable backend target, its row is not on the case,
 * or there is nothing to send yet).
 */
export async function saveCorrectionField(
  api: SaveApi,
  caseId: string,
  ref: string,
  draft: FilingDraft,
  onPartySaved?: PartySaved,
): Promise<boolean> {
  const parsed = parseFieldRef(ref);
  if (!parsed) return false;
  const { fieldId, instance } = parsed;

  if (fieldId.startsWith("CHQ")) {
    const cheque = draft.cheques[instance];
    if (!cheque) return false;
    // CHQ-8/CHQ-9 are the return memo's dates; the rest are the cheque leaf's.
    if (fieldId === "CHQ-8" || fieldId === "CHQ-9") {
      if (!cheque.returnMemoEvidenceId) return false;
      await api.updateEvidence(caseId, cheque.returnMemoEvidenceId, {
        evidenceInfo: returnMemoEvidenceInfo(cheque),
      });
      return true;
    }
    if (!cheque.chequeEvidenceId) return false;
    await api.updateEvidence(caseId, cheque.chequeEvidenceId, {
      evidenceInfo: chequeEvidenceInfo(draft.cheques, instance),
    });
    return true;
  }

  if (fieldId.startsWith("LDN")) {
    const notice = draft.notices[instance];
    if (!notice?.noticeEvidenceId) return false;
    await api.updateEvidence(caseId, notice.noticeEvidenceId, {
      evidenceInfo: demandNoticeEvidenceInfo(notice),
    });
    return true;
  }

  if (fieldId.startsWith("LIT")) {
    const complainant = draft.complainants[instance];
    if (!complainant) return false;

    // LIT-11..16 are PoA holder fields — write the holder participant, not the complainant.
    // The holder is a separate backend participant with its own id.
    const litNum = parseInt(fieldId.slice(4), 10);
    if (litNum >= 11 && litNum <= 16) {
      const holder = complainant.savedPoaHolder;
      if (!holder) return false;
      const body = poaHolderBody(complainant);
      if (!body) return false;
      const json = JSON.stringify(body);
      if (json === holder.body) return false;
      await api.updateParticipant(
        caseId,
        holder.participantId,
        poaHolderPatch(body, JSON.parse(holder.body) as PoaHolderBody),
      );
      return true;
    }

    // LIT-1..10, LIT-17+: complainant's own fields — write the complainant body whole.
    // A party is written whole — the backend cannot tell which of its values changed, and
    // answers every open flag on it from this one write. So it is never written half-typed:
    // an address missing a part is refused, and the screen commits as typing pauses.
    if (complainant.type === "individual" && !addressFilled(complainant.res)) return false;
    // The filer may be the complainant ("self"), which the saved body records.
    const before = savedBody(complainant.savedBodies?.[0]);
    const wasSelf = !!before && "self" in before && before.self === true;
    return writeParty(api, caseId, onPartySaved, {
      section: "LIT",
      record: instance,
      role: "complainants",
      row: instance,
      participantId: complainant.caseParticipantIds?.[0],
      body: complainantBodies(complainant, wasSelf)[0],
      savedJson: complainant.savedBodies?.[0],
    });
  }

  if (fieldId.startsWith("ACC")) {
    // The flag counts accused people; the draft's rows are accused parties.
    const row = accusedRowForOrdinal(draft, instance);
    const accused = row === undefined ? undefined : draft.accused[row];
    if (row === undefined || !accused) return false;
    return writeParty(api, caseId, onPartySaved, {
      section: "ACC",
      record: instance,
      role: "accused",
      row,
      participantId: accused.caseParticipantIds?.[0],
      body: accusedBodies(accused)[0],
      savedJson: accused.savedBodies?.[0],
    });
  }

  if (fieldId.startsWith("WIT")) {
    const witness = draft.witnesses[instance];
    if (!witness) return false;
    return writeParty(api, caseId, onPartySaved, {
      section: "WIT",
      record: instance,
      role: "witnesses",
      row: instance,
      participantId: witness.caseParticipantIds?.[0],
      body: witnessBodies(witness)[0],
      savedJson: witness.savedBodies?.[0],
    });
  }

  // Jurisdiction details section. JUR-9/10/11 are auto-computed and stay explain-only, so
  // the only correctable JUR field arriving here is JUR-12 (condonation reason). The whole
  // section is PUT — the backend replaces whatever it held — so we always send the full body.
  if (fieldId.startsWith("JUR")) {
    const body = jurisdictionDetails(draft);
    if (!body) return false;
    await api.saveDetails(caseId, "jurisdiction_limitation", body);
    return true;
  }

  // ADR/prayer section. PRY-5 (ADR preference) is the only correctable PRY field. The
  // whole section is PUT, same as jurisdiction.
  if (fieldId.startsWith("PRY")) {
    const body = adrPrayerDetails(draft);
    if (!body) return false;
    await api.saveDetails(caseId, "adr_other_prayer", body);
    return true;
  }

  return false;
}

/**
 * Write every party (complainants, accused, witnesses) and details section (jurisdiction, prayer)
 * in the draft to the backend in one pass. Used by mode=ALL corrections where there are no
 * per-field flags, so the whole filing is open for editing and must be flushed before submit.
 * Skips any party that has not changed from its last saved body.
 */
export async function flushAllParties(
  api: SaveApi,
  caseId: string,
  draft: FilingDraft,
  onPartySaved?: PartySaved,
): Promise<void> {
  for (let i = 0; i < draft.complainants.length; i++) {
    const complainant = draft.complainants[i];
    if (!complainant) continue;
    if (complainant.type === "individual" && !addressFilled(complainant.res)) continue;
    const before = complainant.savedBodies?.[0]
      ? (JSON.parse(complainant.savedBodies[0]) as AnyPartyInput)
      : undefined;
    const wasSelf = !!before && "self" in before && (before as { self?: boolean }).self === true;
    await writeParty(api, caseId, onPartySaved, {
      section: "LIT",
      record: i,
      role: "complainants",
      row: i,
      participantId: complainant.caseParticipantIds?.[0],
      body: complainantBodies(complainant, wasSelf)[0],
      savedJson: complainant.savedBodies?.[0],
    });
  }
  for (let i = 0; i < draft.accused.length; i++) {
    const accused = draft.accused[i];
    if (!accused) continue;
    await writeParty(api, caseId, onPartySaved, {
      section: "ACC",
      record: i,
      role: "accused",
      row: i,
      participantId: accused.caseParticipantIds?.[0],
      body: accusedBodies(accused)[0],
      savedJson: accused.savedBodies?.[0],
    });
  }
  for (let i = 0; i < draft.witnesses.length; i++) {
    const witness = draft.witnesses[i];
    if (!witness) continue;
    await writeParty(api, caseId, onPartySaved, {
      section: "WIT",
      record: i,
      role: "witnesses",
      row: i,
      participantId: witness.caseParticipantIds?.[0],
      body: witnessBodies(witness)[0],
      savedJson: witness.savedBodies?.[0],
    });
  }
  const jBody = jurisdictionDetails(draft);
  if (jBody) await api.saveDetails(caseId, "jurisdiction_limitation", jBody);
  const pBody = adrPrayerDetails(draft);
  if (pBody) await api.saveDetails(caseId, "adr_other_prayer", pBody);
}

/**
 * Told when a flagged document was replaced on the case: the slot it sits in, the document that
 * is now there (a further replacement names this one), and which flagged document and local
 * file it answers — to record on the draft's slot.
 */
export type DocumentReplaced = (
  slotKey: string,
  replacement: { caseDocumentId: string; flaggedDocumentId: string; fileId: string },
) => void;

/**
 * Replace the document a flag names with the file the filer chose for its slot
 * (`POST …/case-documents/{id}/replace`): the backend keeps the type and the links, and records
 * the re-upload against the flag, so nothing else is sent. Returns whether a file was sent —
 * false when the slot still holds the file scrutiny saw, or the chosen one was already sent.
 * `readFile` reads the chosen file back from this browser's store.
 */
export async function replaceFlaggedDocument(
  api: Pick<CaseFilingRepository, "replaceDocument">,
  caseId: string,
  flaggedDocumentId: string,
  draft: FilingDraft,
  readFile: (fileId: string) => Promise<Blob | null>,
  onReplaced: DocumentReplaced,
  replacedWithId?: string | null,
): Promise<boolean> {
  const slot = slotForFlaggedDocument(draft, flaggedDocumentId, replacedWithId);
  const file = slot?.file;
  const current = slot?.caseDocumentId;
  if (!slot || !file || !current) return false;
  // Still the document scrutiny saw (a stand-in for it, not a file of the filer's).
  if (isCaseDocumentRefId(file.id)) return false;
  // Sent already — kept on the slot, so reopening the screen does not send it again.
  if (slot.correctionReplacement?.fileId === file.id) return false;

  const blob = await readFile(file.id);
  if (!blob) throw new Error("The chosen file is no longer stored in this browser.");
  const replaced = await api.replaceDocument(caseId, current, blob, file.name);
  onReplaced(slot.key, {
    caseDocumentId: replaced.caseDocumentId,
    flaggedDocumentId,
    fileId: file.id,
  });
  return true;
}
