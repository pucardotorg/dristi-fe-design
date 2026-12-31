/**
 * The backend case behind a filing (dristi-be "Case Filing API"): its request and response
 * shapes, the upload type for each slot, and what to tell the person when a call fails.
 *
 * The calls themselves are `CaseFilingRepository` in `./repository.ts`, answered by the
 * backend (`createCaseFilingApi` in `./http.ts`) or the sandbox (`SandboxCaseFiling` in
 * `./indexeddb.ts`). Reach them through `getCaseFilingRepository()` from `./index.ts`. Both answer with these shapes and
 * fail with the same `ApiError`s, so `caseFilingErrorMessage` reads either.
 *
 * The backend creates the case lazily, on the first save, and gives it the draft
 * session's id — so the id `startDraft` returns is the case id for the life of the
 * filing, and the local draft is stored under it.
 */

import { isApiError } from "@/lib/api";

import { caseFilingCopy as copy } from "../content";
import type {
  BankBranch,
  PinArea,
  CaseRole,
  CaseStatus,
  CaseSummary,
  DropDownEntry,
  DropDownName,
  IntakeDocType,
  PaperFallbackReason,
} from "../types";
import { partyFieldMessage } from "./party-field-errors";

/** Registered case-filing error codes this file branches on (spec §7). */
const E_CASE_SUBMITTED = "E07001";
const E_TYPE_NOT_ACCEPTED = "E07002";
/** The person is already a witness for this side. */
const E_WITNESS_EXISTS = "E07033";
/** A document's type does not fit what it is linked to: a notice paper on evidence that is not a demand notice. */
const E_NOT_A_NOTICE = "E07030";
/** A scan sent with `case_evidence_id`: it is linked from its evidence row instead. */
const E_EVIDENCE_LINK_NOT_ALLOWED = "E07031";
/** No active evidence with that id on the case — wrong id, or the evidence was removed. */
const E_EVIDENCE_NOT_ON_CASE = "E07032";

export type CaseDocumentType =
  | "BOUNCED_CHEQUE"
  | "RETURN_MEMO"
  | "LEGAL_DEMAND_NOTICE"
  | "PROOF_OF_DISPATCH"
  | "PROOF_OF_DELIVERY_OF_DEMAND_NOTICE"
  | "REPLY_TO_DEMAND_NOTICE"
  | "PROOF_OF_DEBT"
  | "AFFIDAVIT"
  | "VAKALATNAMA"
  | "POA_DOCUMENT"
  | "OTHER_SUPPORTING_DOCUMENT"
  | "IDENTITY_PROOF"
  | "PROOF_OF_TRANSACTION";

/**
 * The backend type for each upload slot. The type says what a document is, not which
 * cheque or party it is for — every cheque's scan is a `BOUNCED_CHEQUE`.
 */
const DOCUMENT_TYPE: Record<IntakeDocType, CaseDocumentType> = {
  "cheque-front": "BOUNCED_CHEQUE",
  "return-memo": "RETURN_MEMO",
  "demand-notice": "LEGAL_DEMAND_NOTICE",
  "dispatch-proof": "PROOF_OF_DISPATCH",
  "delivery-proof": "PROOF_OF_DELIVERY_OF_DEMAND_NOTICE",
  "notice-reply": "REPLY_TO_DEMAND_NOTICE",
  "id-proof": "IDENTITY_PROOF",
  poa: "POA_DOCUMENT",
  // Who it identifies is the participant it is linked to: the PoA holder, not the complainant.
  "poa-holder-id-proof": "IDENTITY_PROOF",
  vakalatnama: "VAKALATNAMA",
  other: "OTHER_SUPPORTING_DOCUMENT",
  supporting: "PROOF_OF_TRANSACTION",
  // PSS Act. The backend has no type for a mandate or a representative's authority yet;
  // they are saved as other supporting documents under their own name (`caseUploadFor`).
  "debit-mandate": "OTHER_SUPPORTING_DOCUMENT",
  "loan-statement": "PROOF_OF_DEBT",
  "loan-agreement": "PROOF_OF_DEBT",
  "representative-authority": "OTHER_SUPPORTING_DOCUMENT",
};

export function caseDocumentType(docType: IntakeDocType): CaseDocumentType {
  return DOCUMENT_TYPE[docType];
}

/** What the backend keeps beside an uploaded file, and whose it is. */
export type CaseDocumentMeta = {
  /** The filer said the file is an original digital file, not a scan. */
  isDigital?: boolean;
  /** The filer's own name for the document — a custom row's typed name. */
  displayName?: string;
  /**
   * The participant the document belongs to: a complainant's identity proof,
   * vakalatnama or PoA document.
   */
  caseParticipantId?: string;
  /**
   * The demand notice's evidence row a notice paper belongs to: its proof of dispatch,
   * proof of delivery or reply. A scan (cheque, return memo, notice) never takes this —
   * its evidence row links to it instead (`updateEvidence`).
   */
  caseEvidenceId?: string;
};

/** A change to a saved document. A field left out is kept; `null` removes it. */
export type CaseDocumentPatch = {
  case_participant_id?: string | null;
  case_evidence_id?: string | null;
  is_digital?: boolean | null;
  display_name?: string | null;
};

/** The patch that brings a saved document's details and link to `meta`. */
export function documentPatch(meta: CaseDocumentMeta): CaseDocumentPatch {
  const patch: CaseDocumentPatch = {};
  if ("isDigital" in meta) patch.is_digital = meta.isDigital ?? null;
  if ("displayName" in meta) patch.display_name = meta.displayName?.trim() || null;
  if ("caseParticipantId" in meta) patch.case_participant_id = meta.caseParticipantId ?? null;
  if ("caseEvidenceId" in meta) patch.case_evidence_id = meta.caseEvidenceId ?? null;
  return patch;
}

export type UploadedCaseDocument = {
  caseId: string;
  caseDocumentId: string;
  documentType: string;
};

/**
 * A saved document as the case lists it (`GET /cases/{id}/case-documents/`): what it is, what
 * it is linked to, and the file's name and size — enough to show it and to find its place on
 * the form, without fetching the file.
 */
export type CaseDocumentRead = {
  caseDocumentId: string;
  documentType: string;
  /** The party it belongs to (an identity proof, a vakalatnama), or `null`. */
  caseParticipantId: string | null;
  /** The demand notice's evidence row it belongs to (its dispatch, delivery, reply), or `null`. */
  caseEvidenceId: string | null;
  fileName: string;
  fileSize: number;
  /** Whether the document was submitted as natively digital; `null` when unset. */
  isDigital?: boolean | null;
  /** A user-given name for the document, or `null` when none. */
  displayName?: string | null;
};

/* Party bodies, as the backend reads them (dristi-be `cases/serializers.py`). */

export type AddressInput = {
  line1: string;
  city: string;
  pincode: string;
  district: string;
  state: string;
  /** Required on an accused's or a witness's address; optional on a complainant's. */
  police_station?: string;
};

export type PersonInput = {
  name: string;
  age?: number;
  gender?: "MALE" | "FEMALE" | "OTHER";
  disability_status?: boolean;
};

/**
 * Someone's mobile numbers, emails and addresses on this case; the first of each is the
 * primary. A person's mobiles are E.164 (`+91…`); an institution's may be landlines. A
 * list may not hold the same value twice (emails compared ignoring case). On PATCH, a list
 * sent replaces the whole list and a list left out is kept.
 */
export type ContactLists = {
  mobile_numbers?: string[];
  email_addresses?: string[];
  addresses?: Partial<AddressInput>[];
};

export type InstitutionInput = ContactLists & {
  entity_type?: string;
  entity_name: string;
  pan?: string;
  cin?: string;
  /**
   * The filer declared they will not give a PAN or CIN. A complainant institution needs a
   * PAN, a CIN or this, or the backend refuses it (400).
   */
  pan_cin_skip_declared?: true;
  /**
   * Accused institution only: the filer declared they know no phone or email of the
   * institution itself (PRD ACC-6/7). It belongs to the institution, not the summoned
   * person, so the backend takes it here — not at the participant level, where it is the
   * person's own. Sent only while the institution has none.
   */
  contact_details_unknown_declared?: true;
};

/**
 * A complainant or an accused: a person, an institution, or a person for an institution.
 * The contact lists are the individual's; an institution's own go inside `institution`,
 * and one with nobody acting for it sends none outside it.
 */
export type PartyInput = ContactLists & {
  /**
   * The filer themselves: the backend uses their own person, linked to their account and
   * `VERIFIED`, and refuses `person` alongside it. Only for a complainant.
   */
  self?: true;
  person?: PersonInput;
  institution?: InstitutionInput;
  /**
   * Accused only, in place of `institution`: another person summoned for a company already
   * accused on the case, which keeps its details and contacts. Needs `person`.
   */
  institution_id?: string;
  /** The person's capacity for the institution; only with both. */
  designation?: string;
  /** An individual complainant's, only when it differs from their first address. */
  permanent_address?: Partial<AddressInput>;
  is_party_in_person: boolean;
  /**
   * Individual complainants only: whether a power of attorney was given (`LIT-10`). The
   * backend's completeness check asks for the PoA holder's identity proof only when it is.
   */
  poa_given?: boolean;
  /** Accused only: does the accused reside within this court's jurisdiction. */
  resides_within_jurisdiction?: boolean;
  /**
   * Accused only: the filer declared they have no knowledge of the accused's phone or
   * email and cannot locate them with reasonable effort. Sent only while there is none.
   */
  contact_details_unknown_declared?: true;
  /** Complainants appearing in person only; rich-text editor output with visible text. */
  party_in_person_affidavit?: string;
  additional_details: Record<string, unknown>;
};

/**
 * A PoA holder: always a person (or the filer, as `self`), with at least one address. One
 * mandate is granted for each party in `represented_participant_ids`.
 */
export type PoaHolderInput = ContactLists & {
  self?: true;
  person?: PersonInput;
  /** Only when it differs from their first address. */
  permanent_address?: Partial<AddressInput>;
  represented_participant_ids: string[];
  additional_details: Record<string, unknown>;
};

/** A party just added: its participant, and the institution it is (`null` for a person). */
export type AddedParty = { participantId: string; institutionId: string | null };

/** A PoA holder on the case, and the mandates they were granted. */
export type AddedPoaHolder = { participantId: string; mandateIds: string[] };

/** Whose witness: the side that calls them. */
export type WitnessSide = "COMPLAINANT" | "ACCUSED";

/**
 * A witness: always a person, with at least one address, each with a police station. The
 * mobile number is optional.
 */
export type WitnessInput = ContactLists & {
  person: PersonInput;
  /** Their job title ("Branch manager"), kept on the case's copy. */
  designation?: string;
  side: WitnessSide;
  what_will_witness_prove?: string;
  additional_details: Record<string, unknown>;
};

export type PartyRole = "complainants" | "accused" | "witnesses";

/**
 * What PATCH may change: the case's copy of the details, never who the party is. The
 * contact lists are sent whole, since each one sent replaces the list.
 */
export type ParticipantPatch = ContactLists & {
  /** `null` clears the name on the case: the backend takes it as not given. */
  name_at_filing: string | null;
  gender_at_filing: PersonInput["gender"] | null;
  age_at_filing: number | null;
  designation_at_filing?: string | null;
  /** People only; `null` means not answered. */
  disability_status?: boolean | null;
  /**
   * Institution participants only: re-links the participant to the institution its PAN or
   * CIN names, creating one when there is none. Sent only when the company itself changed.
   */
  institution?: Omit<InstitutionInput, keyof ContactLists>;
  /**
   * Institution participants only: the company's own contact lists, without re-linking it,
   * and — for an accused institution — whether its contacts are declared unknown. The
   * declaration rides here rather than on the participant, whose own declaration is the
   * summoned person's; `false` withdraws one made earlier.
   */
  institution_contacts?: Required<ContactLists> & { contact_details_unknown_declared?: boolean };
  /** Individual complainants and PoA holders only; `null` makes it the first address. */
  permanent_address?: Partial<AddressInput> | null;
  /** Complainants and accused only. */
  is_party_in_person?: boolean;
  /** Individual complainants only; `null` clears the answer. */
  poa_given?: boolean | null;
  /** Accused only. */
  resides_within_jurisdiction?: boolean;
  /** Accused only. */
  contact_details_unknown_declared?: boolean;
  /** Complainants only; `null` clears it. */
  party_in_person_affidavit?: string | null;
  additional_details: Record<string, unknown>;
  /** Witnesses only. */
  side?: WitnessSide;
  what_will_witness_prove?: string;
};

/** The backend refuses a shorter search, so it cannot list every advocate. */
export const ADVOCATE_SEARCH_MIN_LENGTH = 2;

/** An approved advocate, as the search returns them. `id` is what a case is given. */
export type FoundAdvocate = { id: string; name: string; barNumber: string };

/* What `GET /cases/{id}` returns of the parties: the case's own copies of them. */

export type AddressRead = {
  address_id?: string;
  line1: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
  police_station: string | null;
};

/** Someone's contacts on this case, each list primary first. */
export type ContactListsRead = {
  mobile_numbers: string[];
  email_addresses: string[];
  addresses: AddressRead[];
};

/**
 * The institution's row, with its own contacts on this case. PAN, CIN and the skip
 * declaration are `null` but for a complainant; the contacts-unknown declaration is `null`
 * but for an accused.
 */
export type InstitutionRead = ContactListsRead & {
  // Optional on a partly filled case; read back as "" for the form.
  entity_name: string | null;
  entity_type: string;
  pan: string | null;
  cin: string | null;
  pan_cin_skip_declared: boolean | null;
  /** Whether the accused institution's own contacts are declared unknown (PRD ACC-6/7). */
  contact_details_unknown_declared: boolean | null;
};

export type ParticipantRole = "COMPLAINANT" | "ACCUSED" | "WITNESS" | "POA_HOLDER";

/** A participant. The contact lists are the person's (empty for an institution alone). */
export type ParticipantRead = ContactListsRead & {
  case_participant_id: string;
  person_id: string | null;
  institution_id: string | null;
  role: ParticipantRole;
  ordinal: number;
  name_at_filing: string | null;
  gender_at_filing: string | null;
  age_at_filing: number | null;
  designation_at_filing: string | null;
  institution: InstitutionRead | null;
  /** `null` when not answered, or for an institution alone. */
  disability_status: boolean | null;
  /** Only when it differs from the first address. */
  permanent_address: AddressRead | null;
  is_party_in_person: boolean;
  /** Individual complainants only: whether a power of attorney was given; `null` unanswered. */
  poa_given?: boolean | null;
  resides_within_jurisdiction: boolean | null;
  contact_details_unknown_declared: boolean;
  party_in_person_affidavit: string | null;
  additional_details: Record<string, unknown>;
  /** What only a witness has; `null` for every other role. */
  witness?: WitnessRead | null;
  updated_at: string;
};

export type WitnessRead = {
  side: WitnessSide;
  what_will_witness_prove: string | null;
  additional_details: Record<string, unknown>;
};

/** A cheque, return memo or demand notice; `evidence_info` comes back exactly as saved. */
export type EvidenceRead = {
  case_evidence_id: string;
  case_document_id: string | null;
  evidence_type: string;
  /** The row's place within its type, 1-based; it never changes while the row exists. */
  ordinal: number;
  evidence_info: Record<string, unknown>;
};

export type RepresentationRead = {
  representation_id: string;
  advocate_id: string;
  advocate_name: string;
  bar_registration_id: string;
  client_participant_id: string;
};

export type PoaMandateRead = {
  poa_mandate_id: string;
  poa_participant_id: string;
  represented_participant_id: string;
};

/** The active parties, advocates and mandates on a case, as the case recorded them. */
export type CaseRead = {
  participants: ParticipantRead[];
  representations: RepresentationRead[];
  poa_mandates: PoaMandateRead[];
  evidence: EvidenceRead[];
  /** One object per details section saved (`jurisdiction_limitation`, `adr_other_prayer`). */
  details: Record<string, Record<string, unknown>>;
  /** `null` before it is first saved. */
  affidavit: string | null;
  /** Where the case is in e-filing. Absent when the answer names no status this app knows. */
  status?: CaseStatus;
  /**
   * When the case was first filed (paid and sent to scrutiny); kept through a correction
   * round, so a filed case back in `PENDING_SIGN` is one being signed again. Absent where
   * the source does not say (the sandbox).
   */
  filed_at?: string | null;
};

/** One row of `GET /cases` (`CaseListItemSerializer`). */
export type CaseListItem = {
  case_id: string;
  case_type: string;
  status: string;
  party_title: string | null;
  cause_of_action_date: string | null;
  created_at: string;
  updated_at: string;
  filed_at: string | null;
  /** The caller's view of the case; absent from backends older than the involved list. */
  my_role?: string | null;
  filing_side?: boolean;
  signatures_done?: number | null;
  signatures_total?: number | null;
  my_signature_owed?: boolean;
  /** A decimal string, "1250.00"; `null` unless pending payment with a bill raised. */
  amount_due?: string | null;
  filing_number?: string | null;
  case_number?: string | null;
};

const CASE_ROLES: readonly CaseRole[] = ["FILER", "ADVOCATE", "POA_HOLDER", "COMPLAINANT"];

function caseRoleOf(value: unknown): CaseRole | null {
  return CASE_ROLES.find((r) => r === value) ?? null;
}

const countOf = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;

/** A decimal amount as rupees, or `null` when there is none or it can't be read. */
export function amountOf(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const CASE_STATUSES: readonly CaseStatus[] = [
  "DRAFT_IN_PROGRESS",
  "PENDING_SIGN",
  "PENDING_PAYMENT",
  "UNDER_SCRUTINY",
  "PENDING_CORRECTION",
  "PENDING_REGISTRATION",
  "REGISTERED",
];

export function isCaseStatus(value: unknown): value is CaseStatus {
  return CASE_STATUSES.some((s) => s === value);
}

/** The app's case type for a backend one; only cheque bounce has a filing flow. */
const CASE_TYPES: Record<string, CaseSummary["caseType"]> = { CHEQUE_BOUNCE: "s138" };

/**
 * A list row as the app shows it, or `null` for one it cannot open: a case type with no
 * filing flow here, or a status this build does not know.
 */
export function toCaseSummary(row: CaseListItem): CaseSummary | null {
  const caseType = CASE_TYPES[row.case_type];
  if (!caseType || !isCaseStatus(row.status) || typeof row.case_id !== "string") return null;
  return {
    id: row.case_id,
    caseType,
    status: row.status,
    partyTitle: row.party_title?.trim() || null,
    causeOfActionDate: row.cause_of_action_date || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    filedAt: row.filed_at,
    myRole: caseRoleOf(row.my_role),
    // A backend older than the involved list sends none of these and lists only the
    // caller's own filings, so a missing `filing_side` is theirs.
    filingSide: row.filing_side ?? true,
    signaturesDone: countOf(row.signatures_done),
    signaturesTotal: countOf(row.signatures_total),
    mySignatureOwed: row.my_signature_owed === true,
    amountDue: amountOf(row.amount_due),

    filingNumber: row.filing_number ?? null,
    caseNumber: row.case_number ?? null,
  };
}

/** Most recently changed first, the order every cases list reads in. */
export function newestFirst(a: CaseSummary, b: CaseSummary): number {
  return b.updatedAt.localeCompare(a.updatedAt);
}

/** An `evidence_info` body; its keys and value types are the backend's per-type schema. */
export type EvidenceInfo = Record<string, string | number | boolean>;

export type SavedEvidence = {
  caseEvidenceId: string;
  evidenceType: string;
  /** The row's place within its evidence type, 1-based (cheque #1, return memo #1, …). */
  ordinal: number;
};

/**
 * What to tell the person when a case-filing call fails. Registered codes first, then
 * the status, then the backend's own message.
 */
export function caseFilingErrorMessage(error: unknown): string {
  if (!isApiError(error)) return copy.generic;
  if (error.kind === "network" || error.kind === "timeout") return copy.unreachable;
  if (error.kind !== "http") return copy.generic;
  if (error.hasCode(E_CASE_SUBMITTED)) return copy.submitted;
  if (error.hasCode(E_TYPE_NOT_ACCEPTED)) return copy.documentTypeNotAccepted;
  if (error.hasCode(E_WITNESS_EXISTS)) return copy.witnessExists;
  if (error.hasCode(E_EVIDENCE_NOT_ON_CASE)) return copy.noticeNotOnCase;
  if (error.hasCode(E_NOT_A_NOTICE) || error.hasCode(E_EVIDENCE_LINK_NOT_ALLOWED)) {
    return copy.noticeLinkFailed;
  }
  if (error.status === 401 || error.status === 403) return copy.sessionEnded;
  if (error.status === 404) return copy.draftGone;
  if (error.status === 413) return copy.fileTooLarge;
  return partyFieldMessage(error) ?? error.fieldError("file") ?? error.message;
}

/**
 * True when reading a case failed only because the case has not been saved yet.
 *
 * Nothing is stored on the server until a step's first save, so the first read of a new
 * filing answers 404. A step that reads the case treats this as "nothing on the case yet"
 * rather than a failure (see `loadFromCase` in use-case-parties / use-case-advocates).
 */
export function isCaseNotYetSaved(error: unknown): boolean {
  return isApiError(error) && error.status === 404;
}

/**
 * True when a write failed only because the case has already been submitted — someone else
 * (another tab, a reload racing a resubmit already in flight) finished the correction round
 * first. The caller treats this as the round having moved on, not a failed save.
 */
export function isCaseSubmitted(error: unknown): boolean {
  return isApiError(error) && error.hasCode(E_CASE_SUBMITTED);
}

/**
 * True when updating an evidence row failed because the row is no longer on the case — it was
 * removed elsewhere (another tab or device, or a reset). The id we held is stale; the caller
 * forgets it and recreates the row from the current fields rather than PATCHing it forever.
 */
export function isEvidenceGone(error: unknown): boolean {
  return (
    isApiError(error) &&
    error.kind === "http" &&
    (error.status === 404 || error.hasCode(E_EVIDENCE_NOT_ON_CASE))
  );
}

/** A location as the `/locations` routes return it: only the fields read here. */
export type LocationBody = {
  code?: unknown;
  name?: unknown;
  location_type?: unknown;
};

/** The district code in a pincode's ancestor chain, or `null` when it has none. */
export function districtCodeOf(
  ancestors: readonly LocationBody[] | null | undefined,
): string | null {
  const district = ancestors?.find((a) => a.location_type === "district");
  return typeof district?.code === "string" ? district.code : null;
}

/** The district and state named in a pincode's ancestor chain, or `null` without both. */
export function pinAreaOf(ancestors: readonly LocationBody[]): PinArea | null {
  const nameOf = (type: string) => {
    const name = ancestors.find((a) => a.location_type === type)?.name;
    return typeof name === "string" ? name.trim() : "";
  };
  const district = nameOf("district");
  const state = nameOf("state");
  return district && state ? { district, state } : null;
}

/** The stations' names, trimmed, without blanks or repeats, in alphabetical order. */
export function stationNames(rows: readonly LocationBody[]): string[] {
  const names = rows
    .map((r) => (typeof r.name === "string" ? r.name.trim() : ""))
    .filter((n) => n.length > 0);
  return [...new Set(names)].sort((a, b) => a.localeCompare(b));
}

/** A bank location as `GET /locations/code/{ifsc}` returns it (spec 0007 §8). */
export type BankLocationBody = {
  code?: unknown;
  name?: unknown;
  additional_attributes?: unknown;
};

/**
 * A bank location read as a branch, or `null` when the body is not one. Its name is
 * `<BANK> - <BRANCH>`, split at the first " - ": a branch name may hold one itself, a bank
 * name does not. A name with no separator is all bank.
 */
export function toBankBranch(body: BankLocationBody | null | undefined): BankBranch | null {
  if (typeof body?.code !== "string" || typeof body.name !== "string") return null;
  const name = body.name.trim();
  const at = name.indexOf(" - ");
  const attributes =
    body.additional_attributes && typeof body.additional_attributes === "object"
      ? (body.additional_attributes as Record<string, unknown>)
      : {};
  return {
    ifsc: body.code,
    bank: at < 0 ? name : name.slice(0, at).trim(),
    branch: at < 0 ? "" : name.slice(at + 3).trim(),
    address: typeof attributes.address === "string" ? attributes.address : null,
  };
}

/**
 * Where each drop-down's options live in public configuration
 * (`GET /public-configuration/{set}/{key}`; seeded by dristi-be
 * `data/seed/core/public_configurations.toml`).
 */
export const DROP_DOWN_CONFIG: Record<DropDownName, { set: string; key: string }> = {
  entityType: { set: "efiling", key: "entity_type_drop_down" },
  returnReason: { set: "efiling_cheque_bounce", key: "return_reason_drop_down" },
  natureOfDebt: { set: "efiling_cheque_bounce", key: "nature_of_debt_drop_down" },
  modeOfService: { set: "efiling_cheque_bounce", key: "mode_of_service_drop_down" },
  nonDeliveryReason: { set: "efiling_cheque_bounce", key: "non_delivery_reason_drop_down" },
  paymentStatus: { set: "efiling_cheque_bounce", key: "payment_status_drop_down" },
};

export const DROP_DOWN_NAMES: readonly DropDownName[] = [
  "entityType",
  "returnReason",
  "natureOfDebt",
  "modeOfService",
  "nonDeliveryReason",
  "paymentStatus",
];

/** One public configuration entry (`PublicConfigurationSerializer`). */
export type PublicConfigurationBody = {
  value_type?: unknown;
  config_value?: unknown;
};

/**
 * A drop-down's options from its configuration entry: a JSON `{code: label}` object, in
 * display order. `null` when the entry is not one, so the form keeps its own options.
 */
export function toDropDownEntries(
  body: PublicConfigurationBody | null | undefined,
): DropDownEntry[] | null {
  if (body?.value_type !== "json" || typeof body.config_value !== "string") return null;
  let value: unknown;
  try {
    value = JSON.parse(body.config_value);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  // The codes are upper-case words, never integers, so the object keeps the backend's order.
  const entries = Object.entries(value).flatMap(([code, label]) =>
    typeof label === "string" && label.trim() ? [{ code, label: label.trim() }] : [],
  );
  return entries.length ? entries : null;
}

/**
 * The switch for the "natively digital" question (dristi-be spec 0034): on for Kerala, and a
 * state without the row has it off.
 */
export const NATIVELY_DIGITAL_CONFIG = {
  set: "ui_efiling",
  key: "natively_digital_document_submission_on",
} as const;

/**
 * The switch for confirming a paper-signed complaint by OTP (dristi-be `conf.py`). Off
 * until a state turns it on, and a state without the row has it off.
 */
export const PAPER_SIGNING_CONFIRMATION_CONFIG = {
  set: "ui_efiling",
  key: "paper_signing_confirmation_on",
} as const;

/**
 * A boolean configuration entry read as on or off. Only a boolean entry saying so is on: any
 * other value, like a missing row, is off.
 */
export function toConfigBoolean(body: PublicConfigurationBody | null | undefined): boolean {
  if (body?.value_type !== "boolean" || typeof body.config_value !== "string") return false;
  return ["true", "1", "yes", "on"].includes(body.config_value.trim().toLowerCase());
}

/**
 * What stopped e-signing, as the paper upload names it (`PhysicalSignReason`, efiling
 * SIG-10). Each of the app's reasons has one of the backend's.
 */
export const PAPER_REASON_CODES: Record<PaperFallbackReason, string> = {
  "otp-not-received": "OTP_NOT_RECEIVED",
  "dsc-not-working": "DSC_NOT_WORKING",
  "party-cannot-esign": "OTHER_PARTY_CANNOT_SIGN",
  "server-not-responding": "SERVICE_NOT_RESPONDING",
  other: "OTHER",
};
