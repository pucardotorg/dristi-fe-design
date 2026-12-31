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
  PinArea,
  CaseListScope,
  CaseStatus,
  CaseSummary,
  DropDownLists,
  FilingDraft,
  FilingSettings,
  PaperFallbackReason,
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

/**
 * One filing the scrutiny officer sent back for correction — a row in the "Returned from
 * scrutiny" tab. The id is what a "Fix defects" link navigates by (the case id against the
 * backend). The list carries only what the row shows; the defects themselves are read on
 * the correction screen.
 */
export type ReturnedFiling = {
  id: string;
  /** The filing number, when the case has one. */
  filingNumber: string;
  /** "A vs B" — the cause title. */
  parties: string;
  /** Short case-type label for the column, e.g. "S-138, NI Act". */
  caseType: string;
  /** How many items the officer flagged, for the Defects chip. */
  defectCount: number;
};

/** What a scrutiny send-back flagged, as the filing side corrects it. */
export type CorrectionDefectKind = "field" | "document" | "section" | "oath";

/** One flagged item the officer sent back. */
export type CorrectionDefect = {
  /** The flag id (backend) or a stable id (sandbox). */
  id: string;
  /**
   * The backend target ref the flag points at — a field ref like `CHQ-1[0]`, or the
   * document id for a document. Used to resolve the inline editor; empty in the sandbox.
   */
  ref: string;
  kind: CorrectionDefectKind;
  /** What was flagged, in human words (the officer's label). */
  label: string;
  /** The section it sits in. */
  section: string;
  /** A structured reason for a document ("Blurry / unreadable" …); `null` otherwise. */
  reason: string | null;
  /** The officer's note — the whole instruction. */
  note: string;
  /** The filer's answer so far — the explanation they gave — or `null` while unanswered. */
  answer: string | null;
  /**
   * How the flag was answered, as the backend names it (`CORRECTED`, `EXPLAINED`,
   * `REUPLOADED` …), or `null`/absent while unanswered. Lets the screen show an answer given
   * earlier — before a reload — as an answer. The sandbox leaves it out.
   */
  answerKind?: string | null;
  /**
   * For a document flag answered by a re-upload: the case document that now stands in for the
   * flagged one (the old one is soft-deleted). Lets the screen find the slot from the case alone,
   * without anything kept in this browser. Absent while unanswered and in the sandbox.
   */
  answerDocumentId?: string | null;
  /**
   * Marked by the backend because an earlier date in the chain was flagged, not flagged by the
   * officer. The backend counts it answered once its source is, so the filer is never asked
   * about it. The sandbox leaves it out.
   */
  autoMarked?: boolean;
};

/** Where a submitted correction left the case. */
export type CorrectionsSubmitResult = {
  /** The case status after submitting — `PENDING_SIGN` when it goes on to be signed again. */
  caseStatus: string;
};

/** The latest send-back on a case, grouped as the correction screen groups it. */
export type Corrections = {
  /** Whether the case is still open for correction. */
  open: boolean;
  /** The round this send-back was (2 for the first resubmission). */
  round: number | null;
  /** A registration send-back's single overall comment, when there are no field flags. */
  comment: string;
  /**
   * How the send-back was issued: `"MARKED"` = scrutiny flagged specific fields; `"ALL"` =
   * registration send-back with no individual flags (the entire filing is open for editing);
   * `null` when the backend did not specify.
   */
  mode: "MARKED" | "ALL" | null;
  /** Items the advocate fixes in the filing. */
  flags: CorrectionDefect[];
  /** Documents the advocate re-uploads. */
  documentIssues: CorrectionDefect[];
};

export interface CaseFilingRepository {
  /** Open a cheque bounce draft; its id is the case id for the life of the filing. */
  startDraft(): Promise<{ caseId: string }>;

  /**
   * The signed-in filer's cases that scrutiny sent back for correction
   * (`GET /cases/?status=PENDING_CORRECTION`), each with the number of items flagged.
   * Feeds the "Returned from scrutiny" tab. Only cases the filer **created** are returned
   * today (backend limit); a represent-only advocate's returns are not listed yet.
   */
  listReturnedFilings(): Promise<ReturnedFiling[]>;

  /**
   * What the latest send-back asks the filer to fix (`GET /cases/{id}/corrections/`), or
   * `null` when no such case is accessible. The id is the row id from `listReturnedFilings`
   * (the case id against the backend).
   */
  getCorrections(caseId: string): Promise<Corrections | null>;

  /**
   * Answer a flag without changing the filing — "keep as filed", with a note saying why
   * (`POST /cases/{id}/corrections/flags/{flagId}/explain/`). The court sees it as contested. The
   * note is required.
   */
  explainFlag(caseId: string, flagId: string, note: string): Promise<void>;

  /**
   * Submit the answered corrections (`POST /cases/{id}/corrections/submit/`): the case goes
   * on to be signed again. Needs at least one answered item, or it is refused. Returns where
   * the case went.
   */
  submitCorrections(caseId: string): Promise<CorrectionsSubmitResult>;

  /** Attach a file to the case (creating the case, if this is its first save). */
  uploadDocument(
    caseId: string,
    file: Blob,
    fileName: string,
    documentType: CaseDocumentType,
    meta?: CaseDocumentMeta,
  ): Promise<UploadedCaseDocument>;
  /**
   * The case's active documents (`GET /cases/{caseId}/case-documents/`), each with what it is
   * linked to — so a draft hydrated from the case can put every document on its form slot.
   */
  listDocuments(caseId: string, signal?: AbortSignal): Promise<CaseDocumentRead[]>;
  /**
   * The file behind a saved document
   * (`GET /cases/{caseId}/case-documents/{caseDocumentId}/stream/`), for showing the uploaded
   * scan beside the form (the "View source document" panel) when the draft was hydrated from
   * the backend rather than uploaded in this browser.
   */
  openDocument(caseId: string, caseDocumentId: string): Promise<Blob>;
  /** A saved document's file, to show or download it. */
  getDocumentFile(caseId: string, caseDocumentId: string, signal?: AbortSignal): Promise<Blob>;
  /** Change a saved document's link or details; the file and its type never change. */
  updateDocument(caseId: string, caseDocumentId: string, patch: CaseDocumentPatch): Promise<void>;
  /**
   * Replace a flagged document's file with a new upload
   * (`POST /cases/{caseId}/case-documents/{id}/replace/`). The backend records the re-upload
   * against the flag on that document, so a correction resolves without any extra call.
   * Returns the new document (it keeps the type and the links; a further replacement names it).
   */
  replaceDocument(
    caseId: string,
    caseDocumentId: string,
    file: Blob,
    fileName: string,
  ): Promise<UploadedCaseDocument>;
  /** Take a document off the case. */
  deleteDocument(caseId: string, caseDocumentId: string): Promise<void>;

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
   * The signed-in person's cases in one of `statuses`, most recently changed first. Every
   * page: a filer's list is short enough to read whole. `scope` "mine" (the default) is
   * the cases they started; "involved" adds every case they are on the complainant's side
   * of: as a complainant or PoA holder (by account, or by the mobile number the filer
   * entered for them, from the first draft), or as a complainant's advocate.
   */
  listCases(
    statuses: readonly CaseStatus[],
    signal?: AbortSignal,
    scope?: CaseListScope,
  ): Promise<CaseSummary[]>;

  /**
   * The bank branch with this IFSC, to fill bank details, or `null` when none is known (the
   * filer then types them). The code is never checked against this: branches open between
   * data releases.
   */
  findBankBranch(ifsc: string, signal?: AbortSignal): Promise<BankBranch | null>;

  /**
   * The district and state this 6-digit pincode is in, or `null` when it is not known (the
   * filer then types them).
   */
  findPinArea(pincode: string, signal?: AbortSignal): Promise<PinArea | null>;

  /**
   * The names of the active police stations in the district this 6-digit pincode is in, to
   * suggest for an address; empty when the pincode or its district is not known. Only a
   * suggestion: the filer may type a station that is not listed.
   */
  listPoliceStations(pincode: string, signal?: AbortSignal): Promise<string[]>;
  /**
   * The names of every active police station the backend lists, whatever the district, to
   * suggest without a pincode (for the demo, 2026-12-14). Only a suggestion, as above.
   */
  listAllPoliceStations(signal?: AbortSignal): Promise<string[]>;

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
  /*
   * Signing on paper (dristi-be `physical_sign`, efiling SIG-04, SIG-05, SIG-10): everyone
   * signs the printed copy, the filer uploads it, and each signatory confirms it from the
   * link and code the backend texts to their own phone. The last confirmation marks every
   * signatory signed, and the case moves on to payment.
   */

  /** Sign this frozen case on paper instead (no-op if it is already); refused once anyone has e-signed. */
  switchToPaperSigning(caseId: string): Promise<void>;
  /**
   * Upload the copy everyone signed by hand (a PDF), with what stopped e-signing (`note`
   * is required for "other"). Each signatory is texted a link and code to confirm it; a
   * new copy replaces the last and every confirmation starts over. Returns the package.
   */
  uploadPaperSignedCopy(
    caseId: string,
    file: Blob,
    fileName: string,
    reason: PaperFallbackReason,
    note?: string,
  ): Promise<SigningPackage>;
  /** Text a signatory who has not confirmed their link and a new code again. */
  resendPaperConfirmation(caseId: string, caseParticipantId: string): Promise<void>;
  /**
   * A signatory confirms the uploaded copy with the code texted to them, from their link
   * (`token` names them; no sign-in needed). Refused when the code is wrong or expired.
   */
  confirmPaperSignature(caseId: string, token: string, otp: string): Promise<void>;
}
