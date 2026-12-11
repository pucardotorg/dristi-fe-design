/**
 * Persistence contracts for the e-filing flow. Shared by both teams and only grow: add
 * methods, never rename or remove one that `http.ts` already implements (the type check
 * fails if you do). Each is answered by the sandbox (`./indexeddb.ts`, design) and the
 * backend (`./http.ts`, engineering), and `./index.ts` picks one; screens do not change.
 *
 *   - `FilingRepository`: what the screens keep in this browser, drafts (the whole
 *     `FilingDraft`) and uploaded files (bytes + metadata). It is the working copy of a
 *     draft while sections move to the backend case one by one; it goes once the backend
 *     holds them all. `getRepository()` keeps it in this browser in every build until
 *     drafts get a backend (#52).
 *   - `CaseFilingRepository`: the backend case behind a filing (dristi-be "Case Filing
 *     API"). The steps save to it as they close and read it back as they open.
 *     `getCaseFilingRepository()` picks by `caseFilingSource`. Its request and response
 *     shapes are the backend's own and live in `./cases-api.ts`.
 */

import type { EvidenceType } from "../evidence";
import type {
  BankBranch,
  CaseStatus,
  CaseSummary,
  DropDownLists,
  FilingDraft,
  FilingSettings,
  SigningPackage,
  StoredFileRef,
} from "../types";
import type { ValidationResult } from "../validation";
import type {
  AddedParty,
  AddedPoaHolder,
  CaseDocumentMeta,
  CaseDocumentPatch,
  CaseDocumentRead,
  CaseDocumentType,
  CaseRead,
  EvidenceInfo,
  FoundAdvocate,
  ParticipantPatch,
  PartyInput,
  PartyRole,
  PoaHolderInput,
  SavedEvidence,
  UploadedCaseDocument,
  WitnessInput,
} from "./cases-api";

/** A stored upload: the reference the draft holds plus the bytes. */
export type StoredFile = StoredFileRef & {
  blob: Blob;
  createdAt: string;
};

export interface FilingRepository {
  /* Drafts (and filed cases — a filed case is a draft with `status: "filed"`). */
  listDrafts(): Promise<FilingDraft[]>;
  getDraft(id: string): Promise<FilingDraft | null>;
  putDraft(draft: FilingDraft): Promise<void>;
  deleteDraft(id: string): Promise<void>;

  /* Files */
  putFile(file: StoredFile): Promise<void>;
  getFile(id: string): Promise<StoredFile | null>;
  deleteFile(id: string): Promise<void>;
  /** Drop files no draft references any more (called after a draft is deleted). */
  deleteFiles(ids: string[]): Promise<void>;
}

/* ───────────────────────────────── The backend case ─────────────────────────────── */

/** An evidence row to add; a scan can be linked later. */
export type NewEvidence = {
  evidenceType: EvidenceType;
  evidenceInfo: EvidenceInfo;
  caseDocumentId?: string | null;
};

export interface CaseFilingRepository {
  /** Open a cheque bounce draft; its id is the case id for the life of the filing. */
  startDraft(): Promise<{ caseId: string }>;

  /** Attach a file to the case (creating the case, if this is its first save). */
  uploadDocument(
    caseId: string,
    file: Blob,
    fileName: string,
    documentType: CaseDocumentType,
    meta?: CaseDocumentMeta,
  ): Promise<UploadedCaseDocument>;
  /** Change a saved document's link or details; the file and its type never change. */
  updateDocument(caseId: string, caseDocumentId: string, patch: CaseDocumentPatch): Promise<void>;
  /** Take a document off the case. */
  deleteDocument(caseId: string, caseDocumentId: string): Promise<void>;
  /** Every document on the case, with its file's name and size and what it is linked to. */
  listDocuments(caseId: string, signal?: AbortSignal): Promise<CaseDocumentRead[]>;
  /** A saved document's file, to show or download it. */
  getDocumentFile(caseId: string, caseDocumentId: string, signal?: AbortSignal): Promise<Blob>;

  /** Add a complainant, an accused or a witness (creating the case on its first save). */
  addParty(caseId: string, role: PartyRole, party: PartyInput | WitnessInput): Promise<AddedParty>;
  /** Change the case's copy of a party's details. */
  updateParticipant(
    caseId: string,
    caseParticipantId: string,
    patch: ParticipantPatch,
  ): Promise<void>;
  /** Take a party off the case; the rest of their role is renumbered. */
  removeParticipant(caseId: string, caseParticipantId: string): Promise<void>;

  /** Approved advocates whose name or Bar number contains `query`. */
  searchAdvocates(query: string, signal?: AbortSignal): Promise<FoundAdvocate[]>;
  /** Put an advocate on the case for these parties; one representation id per client. */
  addAdvocate(
    caseId: string,
    advocateId: string,
    clientParticipantIds: string[],
  ): Promise<string[]>;
  /** End a representation. */
  endRepresentation(caseId: string, representationId: string): Promise<void>;

  /** Put a PoA holder on the case, with one mandate per party they act for. */
  addPoaHolder(caseId: string, holder: PoaHolderInput): Promise<AddedPoaHolder>;
  /** Revoke a mandate; revoking a holder's last one takes the holder off the case too. */
  revokePoaMandate(caseId: string, mandateId: string): Promise<void>;

  /** Add a cheque, return memo or demand notice (creating the case on its first save). */
  addEvidence(caseId: string, input: NewEvidence, signal?: AbortSignal): Promise<SavedEvidence>;
  /** Change an evidence row's fields or linked document (`null` unlinks it). */
  updateEvidence(
    caseId: string,
    caseEvidenceId: string,
    patch: { evidenceInfo?: EvidenceInfo; caseDocumentId?: string | null },
    signal?: AbortSignal,
  ): Promise<SavedEvidence>;
  /** Take an evidence row off the case. */
  deleteEvidence(caseId: string, caseEvidenceId: string): Promise<void>;

  /** Replace one case-details section (creating the case on its first save). */
  saveDetails(
    caseId: string,
    section: string,
    data: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<void>;
  /** Replace the sworn affidavit (creating the case on its first save). */
  saveAffidavit(caseId: string, affidavit: string, signal?: AbortSignal): Promise<void>;

  /** Whether the filing is ready to sign, and every missing piece when it is not. */
  validateCase(caseId: string, signal?: AbortSignal): Promise<ValidationResult>;
  /** The parties, advocates, mandates, evidence, details and affidavit on the case. */
  getCase(caseId: string): Promise<CaseRead>;
  /**
   * The cases the signed-in person started that are in one of `statuses`, most recently
   * changed first. Every page: a filer's list is short enough to read whole.
   */
  listCases(statuses: readonly CaseStatus[], signal?: AbortSignal): Promise<CaseSummary[]>;

  /**
   * The bank branch with this IFSC, to fill bank details, or `null` when none is known (the
   * filer then types them). The code is never checked against this: branches open between
   * data releases.
   */
  findBankBranch(ifsc: string, signal?: AbortSignal): Promise<BankBranch | null>;

  /**
   * The names of the active police stations in the district this 6-digit pincode is in, to
   * suggest for an address; empty when the pincode or its district is not known. Only a
   * suggestion: the filer may type a station that is not listed.
   */
  listPoliceStations(pincode: string, signal?: AbortSignal): Promise<string[]>;

  /**
   * The options of the form's drop-downs, as the backend's configuration lists them. A
   * drop-down it does not list is absent, and the form keeps its own options for it.
   */
  getDropDowns(signal?: AbortSignal): Promise<DropDownLists>;

  /** The state's switches for the filing form, from the backend's configuration. */
  getFilingSettings(signal?: AbortSignal): Promise<FilingSettings>;

  /* Signing (dristi-be PR 355). */

  /** The complaint as a PDF, built from the saved case; refused while it is incomplete. */
  getComplaintPdf(caseId: string, signal?: AbortSignal): Promise<Blob>;
  /** Freeze the case for signing (`PENDING_SIGN`): every edit is refused until it returns. */
  submitForSigning(caseId: string): Promise<void>;
  /** The open signing package, or `null` when there is none (not frozen, or not prepared). */
  getSigningPackage(caseId: string, signal?: AbortSignal): Promise<SigningPackage | null>;
  /** Prepare the copy everyone signs (frozen cases only); the same package on a repeat call. */
  prepareSigningPackage(caseId: string): Promise<SigningPackage>;
  /** Record one participant's completed e-signature: the signed PDF becomes the current copy. */
  recordSignature(caseId: string, caseParticipantId: string, signedFileId: string): Promise<void>;
  /** Unfreeze the case for editing: every signature is cleared and the package is dropped. */
  returnToDraft(caseId: string, reason: string): Promise<void>;

  /* Paper signing (`SIG-05`): each complainant, or their PoA holder or authorised
     representative, confirms the uploaded copy with an OTP sent by SMS to their own number
     and typed in on the uploader's screen. `signatoryId` is the complainant-side signatory
     slot (`confirmerSlot`, "sig-c-…"); the case holds the number it is sent to. */

  /**
   * Send the confirmation OTP to this signatory's number (frozen cases only), and where
   * the state asks for an oath, their oath link with it, as a separate SMS.
   */
  sendSigningOtp(caseId: string, signatoryId: string): Promise<void>;
  /** Whether `otp` is the one last sent to this signatory: `false` when wrong or expired. */
  verifySigningOtp(caseId: string, signatoryId: string, otp: string): Promise<boolean>;
}
