/**
 * Filing against the DRISTI backend. Engineering owns this file.
 *
 * Two contracts, each implemented one method at a time as the backend's endpoints arrive,
 * through `@/lib/api`, translating backend shapes here so backend naming never reaches a
 * screen. Until a method exists, calling it rejects with `NotIntegratedError`.
 *
 *   - `HttpFilingRepository` (`FilingRepository`): drafts and file bytes. No endpoints yet,
 *     none guessed: the browser keeps the working copy of a draft (`./indexeddb.ts`).
 *   - `createCaseFilingApi` (`CaseFilingRepository`): the backend case each step saves to.
 *
 *   startDraft          POST   /cases                       { case_type }  → draft_session_id
 *   uploadDocument      POST   /cases/{id}/case-documents   multipart: file, document_type,
 *                                                            is_digital?, display_name?,
 *                                                            case_participant_id?,
 *                                                            case_evidence_id?
 *   updateDocument      PATCH  /cases/{id}/case-documents/{case_document_id}  link and details
 *   deleteDocument      DELETE /cases/{id}/case-documents/{case_document_id}
 *   listDocuments       GET    /cases/{id}/documents        → the case's documents, paged
 *   getDropDowns        GET    /public-configuration/{set}/{key}   → one drop-down's
 *                                                            {code: label}; 404 when unlisted
 *   getFilingSettings   GET    /public-configuration/ui_efiling/natively_digital_document_submission_on
 *                       GET    /public-configuration/ui_efiling/paper_signing_confirmation_on
 *                                                          → each switch; 404 means off
 *   findBankBranch      GET    /locations/code/{ifsc}?location_type=bank&is_active=true
 *                                                          → the branch, or 404 when unknown
 *   findPinArea         GET    /locations/code/PIN_{pincode}/ancestors?is_active=true
 *                                                          → its district and state
 *   listPoliceStations  GET    /locations/code/PIN_{pincode}/ancestors?is_active=true
 *                                                          → the pincode's district, then
 *                       GET    /locations?parent_code={district}&location_type=police_station
 *                                     &is_active=true&page_size=100 → its stations
 *   listAllPoliceStations GET  /locations?location_type=police_station&is_active=true
 *                                     &page_size=100 → every station, page by page
 *   getDocumentFile     GET    /cases/{id}/case-documents/{case_document_id}/stream
 *                                                          → the file, sent inline

 *   addParty            POST   /cases/{id}/complainants | /accused | /witnesses
 *   updateParticipant   PATCH  /cases/{id}/case-participants/{case_participant_id}
 *   removeParticipant   DELETE /cases/{id}/case-participants/{case_participant_id}
 *   searchAdvocates     GET    /advocates?search=           → approved advocates, with their id
 *   addAdvocate         POST   /cases/{id}/advocates        { advocate_id, client_participant_ids }
 *   endRepresentation   DELETE /cases/{id}/representations/{representation_id}
 *   addPoaHolder        POST   /cases/{id}/poa-holders
 *   revokePoaMandate    DELETE /cases/{id}/poa-mandates/{poa_mandate_id}
 *   addEvidence         POST   /cases/{id}/evidence
 *   updateEvidence      PATCH  /cases/{id}/case-evidence/{case_evidence_id}
 *   deleteEvidence      DELETE /cases/{id}/case-evidence/{case_evidence_id}
 *   saveDetails         PUT    /cases/{id}/details/{section}
 *   saveAffidavit       PUT    /cases/{id}/affidavit
 *   validateCase        POST   /cases/{id}/validate
 *   listCases           GET    /cases?created_by=me&status= → the caller's cases, paged
 *                       GET    /cases?status=               → every case they are involved in,
 *                                                            with their part, signatures, amount
 *   getCase             GET    /cases/{id}                  → participants, representations,
 *                                                            poa_mandates, evidence, details,
 *                                                            affidavit
 *   getComplaintPdf     GET    /cases/{id}/complaint-pdf    → application/pdf
 *   submitForSigning    POST   /cases/{id}/submit-for-signing
 *   getSigningPackage   GET    /cases/{id}/complaint-pdf/signing  → package, or 404 when none
 *   prepareSigningPackage POST /cases/{id}/complaint-pdf    → package (current_file_id,
 *                                                            signatories, placeholders)
 *   recordSignature     POST   /cases/{id}/participants/{pid}/sign  { signature_document_id }
 *   returnToDraft       POST   /cases/{id}/return-to-draft  { reason }
 *   switchToPaperSigning POST  /cases/{id}/signing-option/physical
 *   uploadPaperSignedCopy POST /cases/{id}/complaint-pdf/physical-upload  multipart: file,
 *                                                            reason, reason_note → package
 *   resendPaperConfirmation POST /cases/{id}/physical-sign/resend  { case_participant_id }
 *   confirmPaperSignature POST /cases/{id}/physical-sign/confirm  { token, otp }
 *
 * Bulk filing (`lib/bulk/*-repository.ts`) is a sandbox-only demo with its own browser and
 * demo-server storage, and is not switched.
 */

import { api, isApiError, type ApiClient, type Page } from "@/lib/api";

import type { EvidenceType } from "../evidence";
import {
  isNoSigningPackage,
  toSigningPackage,
  type SigningPackageResponse,
} from "../signing-package";
import type {
  BankBranch,
  PinArea,
  CaseListScope,
  CaseStatus,
  CaseSummary,
  DropDownLists,
  FilingSettings,
  PaperFallbackReason,
  SigningPackage,
} from "../types";
import type { ValidationError, ValidationResult } from "../validation";
import {
  ADVOCATE_SEARCH_MIN_LENGTH,
  districtCodeOf,
  isCaseStatus,
  stationNames,
  newestFirst,
  DROP_DOWN_CONFIG,
  DROP_DOWN_NAMES,
  NATIVELY_DIGITAL_CONFIG,
  PAPER_REASON_CODES,
  PAPER_SIGNING_CONFIRMATION_CONFIG,
  toConfigBoolean,
  pinAreaOf,
  toBankBranch,
  toCaseSummary,
  toDropDownEntries,
  type AddedParty,
  type AddedPoaHolder,
  type BankLocationBody,
  type CaseDocumentMeta,
  type CaseDocumentPatch,
  type CaseDocumentRead,
  type CaseDocumentType,
  type CaseListItem,
  type CaseRead,
  type EvidenceInfo,
  type FoundAdvocate,
  type LocationBody,
  type ParticipantPatch,
  type PartyInput,
  type PartyRole,
  type PoaHolderInput,
  type PublicConfigurationBody,
  type SavedEvidence,
  type UploadedCaseDocument,
  type WitnessInput,
} from "./cases-api";
import type {
  CaseFilingRepository,
  CorrectionDefect,
  CorrectionDefectKind,
  Corrections,
  CorrectionsSubmitResult,
  FilingRepository,
  ReturnedFiling,
} from "./repository";
import { CASE_TYPE } from "../options";

/** `GET /cases` list row — only the fields the returned-filings list reads. */
type CaseListRow = {
  case_id?: unknown;
  filing_number?: unknown;
  party_title?: unknown;
};
/** `GET /cases/{id}/corrections/` — only the fields the defect count needs. */
type CorrectionsCountBody = {
  flags?: { auto_marked_by?: unknown }[];
  document_issues?: unknown[];
};

/** One flagged item from `GET /cases/{id}/corrections/`. */
type CorrectionItemBody = {
  id?: unknown;
  target_type?: unknown;
  target_ref?: unknown;
  target_label?: unknown;
  section_id?: unknown;
  reason_code?: unknown;
  note?: unknown;
  /** The flag this one was marked because of (a date down the chain), or `null`. */
  auto_marked_by?: unknown;
  /** The filer's answer, when one has been given. */
  response?: { kind?: unknown; note?: unknown; document_id?: unknown } | null;
};
/** The corrections payload. */
type CorrectionsBody = {
  open?: unknown;
  round?: unknown;
  comment?: unknown;
  mode?: unknown;
  flags?: unknown;
  document_issues?: unknown;
};

/** The backend's `DocumentIssue` codes → the human label the correction view shows. */
const REASON_LABEL: Record<string, string> = {
  BLURRY_UNREADABLE: "Blurry / unreadable",
  WRONG_DOCUMENT: "Wrong document",
  PAGE_MISSING: "Page missing",
  OTHER: "Other",
};

/** `FlagTarget` code → the screen's defect kind. */
const DEFECT_KIND: Record<string, CorrectionDefectKind> = {
  FIELD: "field",
  DOCUMENT: "document",
  SECTION: "section",
  OATH: "oath",
};

function toCorrectionDefect(item: CorrectionItemBody): CorrectionDefect {
  const code = typeof item.reason_code === "string" ? item.reason_code : "";
  const answer =
    item.response && typeof item.response.note === "string" ? item.response.note : null;
  return {
    id: typeof item.id === "string" ? item.id : "",
    ref: typeof item.target_ref === "string" ? item.target_ref : "",
    kind: DEFECT_KIND[String(item.target_type)] ?? "field",
    label: typeof item.target_label === "string" ? item.target_label : "",
    section: typeof item.section_id === "string" ? item.section_id : "",
    reason: REASON_LABEL[code] ?? null,
    note: typeof item.note === "string" ? item.note : "",
    answer,
    answerKind: typeof item.response?.kind === "string" ? item.response.kind : null,
    answerDocumentId:
      typeof item.response?.document_id === "string" ? item.response.document_id : null,
    autoMarked: typeof item.auto_marked_by === "string",
  };
}

function toCorrectionList(value: unknown): CorrectionDefect[] {
  return Array.isArray(value) ? (value as CorrectionItemBody[]).map(toCorrectionDefect) : [];
}

/**
 * The locations above a pincode, active chain only (`PIN_<pincode>`). One the backend does
 * not have answers 404: an empty chain.
 */
async function pinAncestors(
  client: ApiClient,
  pin: string,
  signal?: AbortSignal,
): Promise<LocationBody[]> {
  let ancestors: LocationBody[];
  try {
    ancestors = await client.get<LocationBody[]>(
      `locations/code/${encodeURIComponent(`PIN_${pin}`)}/ancestors`,
      { query: { is_active: "true" }, signal },
    );
  } catch (error) {
    if (isApiError(error) && error.status === 404) return [];
    throw error;
  }
  if (!Array.isArray(ancestors)) throw unexpected("pincode ancestors");
  return ancestors;
}

/** The number of items a send-back flagged, 0 when the corrections read is unavailable. */
async function defectCountOf(client: ApiClient, caseId: string): Promise<number> {
  try {
    const body = await client.get<CorrectionsCountBody>(
      `cases/${encodeURIComponent(caseId)}/corrections/`,
    );
    // Auto-marked chain flags are answered implicitly once their source is corrected;
    // the filer is never shown them, so exclude them from the count shown in the table.
    const flags = Array.isArray(body?.flags)
      ? body.flags.filter((f) => !f.auto_marked_by).length
      : 0;
    const docs = Array.isArray(body?.document_issues) ? body.document_issues.length : 0;
    return flags + docs;
  } catch {
    return 0; // the row still shows; the count just reads 0 until the corrections load
  }
}

export class HttpFilingRepository implements Partial<FilingRepository> {}

/* ───────────────────────────────── The backend case ─────────────────────────────── */

/** Scans can be large and connections slow; the proxy allows 60 s per hop. */
const UPLOAD_TIMEOUT_MS = 60_000;
/** The complaint is rendered on request, and the signing copy merged and stored. */
const PDF_TIMEOUT_MS = 60_000;
/** Pages of 20: a stop for a backend that keeps answering `next`, far above any filer's list. */
const MAX_LIST_PAGES = 50;

type DraftSessionBody = { draft_session_id?: unknown };
type CaseDocumentBody = { case_id?: unknown; case_document_id?: unknown; document_type?: unknown };

/** One row of `GET /cases/{id}/case-documents/`. */
type CaseDocumentListBody = {
  case_document_id?: unknown;
  document_type?: unknown;
  case_participant_id?: unknown;
  case_evidence_id?: unknown;
  file_name?: unknown;
  file_size?: unknown;
  is_digital?: unknown;
  display_name?: unknown;
};

/** A case with more pages of documents than this is cut off, not looped on for ever. */
const DOCUMENT_LIST_MAX_PAGES = 20;
type ParticipantBody = { case_participant_id?: unknown; institution_id?: unknown };
type AdvocateCreatedBody = { representation_ids?: unknown };
type PoaHolderCreatedBody = {
  case_participant_id?: unknown;
  poa_mandate_ids?: unknown;
};
type AdvocateSearchRow = {
  id?: unknown;
  name?: unknown;
  bar_registration_id?: unknown;
};

function unexpected(what: string): Error {
  return new Error(`Unexpected ${what} response from the case service.`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The details sections saved on a case, leaving out anything that is not a section object. */
function detailSections(value: unknown): Record<string, Record<string, unknown>> {
  if (!isRecord(value)) return {};
  const sections: Record<string, Record<string, unknown>> = {};
  for (const [name, data] of Object.entries(value)) if (isRecord(data)) sections[name] = data;
  return sections;
}

type CaseEvidenceBody = { case_evidence_id?: unknown; evidence_type?: unknown; ordinal?: unknown };

function toSavedEvidence(body: CaseEvidenceBody | null): SavedEvidence {
  if (!body || typeof body.case_evidence_id !== "string") throw unexpected("evidence");
  return {
    caseEvidenceId: body.case_evidence_id,
    evidenceType: typeof body.evidence_type === "string" ? body.evidence_type : "",
    ordinal: typeof body.ordinal === "number" ? body.ordinal : 0,
  };
}

/**
 * The backend case calls. `satisfies Partial<...>` rather than a return type, so a method
 * design adds to the contract answers "not connected yet" until it is built here, instead
 * of failing the type check in this file. `index.ts` checks it adds no methods of its own.
 */
export function createCaseFilingApi(client: ApiClient = api) {
  return {
    /** Open a cheque bounce draft. Nothing is stored on the server until the first save. */
    async startDraft(): Promise<{ caseId: string }> {
      const body = await client.post<DraftSessionBody>("cases", {
        case_type: "CHEQUE_BOUNCE",
      });
      if (typeof body?.draft_session_id !== "string") throw unexpected("draft");
      return { caseId: body.draft_session_id };
    },

    /** The filer's cases scrutiny sent back, with the number of items flagged on each. */
    async listReturnedFilings(): Promise<ReturnedFiling[]> {
      const page = await client.get<Page<CaseListRow>>(
        "cases?status=PENDING_CORRECTION&created_by=me",
      );
      const rows = Array.isArray(page?.results) ? page.results : [];
      return Promise.all(
        rows.map(async (row) => {
          const id = typeof row.case_id === "string" ? row.case_id : "";
          return {
            id,
            filingNumber: typeof row.filing_number === "string" ? row.filing_number : "",
            parties: typeof row.party_title === "string" ? row.party_title : "",
            // Only cheque-bounce filings exist today; map case_type when more do.
            caseType: CASE_TYPE.label,
            defectCount: id ? await defectCountOf(client, id) : 0,
          };
        }),
      );
    },

    /** What the latest send-back asks the filer to fix; `null` when no such case is theirs. */
    async getCorrections(caseId: string): Promise<Corrections | null> {
      try {
        const body = await client.get<CorrectionsBody>(
          `cases/${encodeURIComponent(caseId)}/corrections/`,
        );
        const mode = body?.mode;
        return {
          open: body?.open === true,
          round: typeof body?.round === "number" ? body.round : null,
          comment: typeof body?.comment === "string" ? body.comment : "",
          mode: mode === "MARKED" || mode === "ALL" ? mode : null,
          flags: toCorrectionList(body?.flags),
          documentIssues: toCorrectionList(body?.document_issues),
        };
      } catch (error) {
        // No such case for this filer is a real answer, not a failure to retry.
        if (isApiError(error) && error.kind === "http" && error.status === 404) return null;
        throw error;
      }
    },

    /** Keep a flag as filed, with a note why (the court sees it as contested). */
    async explainFlag(caseId: string, flagId: string, note: string): Promise<void> {
      await client.post(
        `cases/${encodeURIComponent(caseId)}/corrections/flags/${encodeURIComponent(flagId)}/explain/`,
        { note },
      );
    },

    /** Replace a flagged document's file; the backend records the re-upload against its flag. */
    async replaceDocument(
      caseId: string,
      caseDocumentId: string,
      file: Blob,
      fileName: string,
    ): Promise<UploadedCaseDocument> {
      const form = new FormData();
      form.append("file", file, fileName);
      const body = await client.post<CaseDocumentBody>(
        `cases/${encodeURIComponent(caseId)}/case-documents/${encodeURIComponent(caseDocumentId)}/replace`,
        form,
        { timeoutMs: UPLOAD_TIMEOUT_MS },
      );
      if (typeof body?.case_document_id !== "string") throw unexpected("document");
      return {
        caseId,
        caseDocumentId: body.case_document_id,
        documentType: typeof body.document_type === "string" ? body.document_type : "",
      };
    },

    /** Submit the answered corrections; the case goes on to be signed again. */
    async submitCorrections(caseId: string): Promise<CorrectionsSubmitResult> {
      const body = await client.post<{ case_status?: unknown }>(
        `cases/${encodeURIComponent(caseId)}/corrections/submit/`,
      );
      return { caseStatus: typeof body?.case_status === "string" ? body.case_status : "" };
    },

    /** Attach a file to the case (creating the case, if this is its first save). */
    async uploadDocument(
      caseId: string,
      file: Blob,
      fileName: string,
      documentType: CaseDocumentType,
      meta: CaseDocumentMeta = {},
    ): Promise<UploadedCaseDocument> {
      const form = new FormData();
      form.append("file", file, fileName);
      form.append("document_type", documentType);
      if (meta.isDigital !== undefined) form.append("is_digital", String(meta.isDigital));
      const displayName = meta.displayName?.trim();
      if (displayName) form.append("display_name", displayName);
      if (meta.caseParticipantId) form.append("case_participant_id", meta.caseParticipantId);
      if (meta.caseEvidenceId) form.append("case_evidence_id", meta.caseEvidenceId);
      const body = await client.post<CaseDocumentBody>(
        `cases/${encodeURIComponent(caseId)}/case-documents`,
        form,
        { timeoutMs: UPLOAD_TIMEOUT_MS },
      );
      if (typeof body?.case_id !== "string" || typeof body.case_document_id !== "string") {
        throw unexpected("document");
      }
      return {
        caseId: body.case_id,
        caseDocumentId: body.case_document_id,
        documentType: typeof body.document_type === "string" ? body.document_type : documentType,
      };
    },

    /** The case's active documents, every page of them (the backend lists twenty at a time). */
    async listDocuments(caseId: string, signal?: AbortSignal): Promise<CaseDocumentRead[]> {
      const documents: CaseDocumentRead[] = [];
      for (let page = 1; page <= DOCUMENT_LIST_MAX_PAGES; page += 1) {
        const body = await client.get<Page<CaseDocumentListBody>>(
          `cases/${encodeURIComponent(caseId)}/case-documents`,
          { query: { page }, signal },
        );
        if (!Array.isArray(body?.results)) throw unexpected("document list");
        for (const row of body.results) {
          if (typeof row?.case_document_id !== "string") continue;
          documents.push({
            caseDocumentId: row.case_document_id,
            documentType: typeof row.document_type === "string" ? row.document_type : "",
            caseParticipantId:
              typeof row.case_participant_id === "string" ? row.case_participant_id : null,
            caseEvidenceId: typeof row.case_evidence_id === "string" ? row.case_evidence_id : null,
            fileName: typeof row.file_name === "string" ? row.file_name : "",
            fileSize: typeof row.file_size === "number" ? row.file_size : 0,
            isDigital: typeof row.is_digital === "boolean" ? row.is_digital : null,
            displayName: typeof row.display_name === "string" ? row.display_name : null,
          });
        }
        if (!body.next) break;
      }
      return documents;
    },

    /** The file behind a saved document, streamed from the case for the source-document panel. */
    async openDocument(caseId: string, caseDocumentId: string): Promise<Blob> {
      const file = await client.get<Blob>(
        `cases/${encodeURIComponent(caseId)}/case-documents/${encodeURIComponent(caseDocumentId)}/stream`,
        { responseType: "blob" },
      );
      if (!(file instanceof Blob)) throw unexpected("document");
      return file;
    },

    /**
     * Change a saved document's link or details. The file and its type cannot change, so
     * this is how a document uploaded before its complainant was saved is linked to them.
     */
    async updateDocument(
      caseId: string,
      caseDocumentId: string,
      patch: CaseDocumentPatch,
    ): Promise<void> {
      await client.patch(
        `cases/${encodeURIComponent(caseId)}/case-documents/${encodeURIComponent(caseDocumentId)}`,
        patch,
      );
    },

    /** Remove a document from the case. The stored file itself is kept by the backend. */
    async deleteDocument(caseId: string, caseDocumentId: string): Promise<void> {
      await client.delete(
        `cases/${encodeURIComponent(caseId)}/case-documents/${encodeURIComponent(caseDocumentId)}`,
      );
    },

    /**
     * A bank branch by its IFSC: a `bank` location keyed by the code (spec 0007 §8). Asked
     * for an active bank only, so a closed branch or a code that is not a bank answers 404,
     * which means "no pre-fill".
     */
    async findBankBranch(ifsc: string, signal?: AbortSignal): Promise<BankBranch | null> {
      const code = ifsc.trim().toUpperCase();
      try {
        const body = await client.get<BankLocationBody>(
          `locations/code/${encodeURIComponent(code)}`,
          { query: { location_type: "bank", is_active: "true" }, signal },
        );
        const branch = toBankBranch(body);
        if (!branch) throw unexpected("bank branch");
        return branch;
      } catch (error) {
        if (isApiError(error) && error.status === 404) return null;
        throw error;
      }
    },

    /** A pincode's district and state: its ancestors among the locations (spec 0007 §7). */
    async findPinArea(pincode: string, signal?: AbortSignal): Promise<PinArea | null> {
      const pin = pincode.replace(/\D/g, "");
      if (pin.length !== 6) return null;
      return pinAreaOf(await pinAncestors(client, pin, signal));
    },

    /**
     * A pincode's police stations (issue #250), in two reads: the pincode's ancestors give
     * its district (`PIN_<pincode>`, active chain only), then that district's active
     * stations. A pincode or district the backend does not have answers 404: no
     * suggestions. State-wide units (railway police) sit under the state and are not listed.
     */
    async listPoliceStations(pincode: string, signal?: AbortSignal): Promise<string[]> {
      const pin = pincode.replace(/\D/g, "");
      if (pin.length !== 6) return [];
      const ancestors = await pinAncestors(client, pin, signal);
      const district = districtCodeOf(ancestors);
      if (!district) return [];
      const rows: LocationBody[] = [];
      for (let page = 1; page <= MAX_LIST_PAGES; page++) {
        const body = await client.get<Page<LocationBody>>("locations", {
          query: {
            parent_code: district,
            location_type: "police_station",
            is_active: "true",
            page_size: "100",
            page: String(page),
          },
          signal,
        });
        if (!Array.isArray(body?.results)) throw unexpected("police stations");
        rows.push(...body.results);
        if (!body.next) break;
      }
      return stationNames(rows);
    },

    /** Every active police station, whatever its district (for the demo, 2026-12-14). */
    async listAllPoliceStations(signal?: AbortSignal): Promise<string[]> {
      const rows: LocationBody[] = [];
      for (let page = 1; page <= MAX_LIST_PAGES; page++) {
        const body = await client.get<Page<LocationBody>>("locations", {
          query: {
            location_type: "police_station",
            is_active: "true",
            page_size: "100",
            page: String(page),
          },
          signal,
        });
        if (!Array.isArray(body?.results)) throw unexpected("police stations");
        rows.push(...body.results);
        if (!body.next) break;
      }
      return stationNames(rows);
    },

    /**
     * Each drop-down's entry in public configuration, asked for by its set and key (open to
     * anyone, signed in or not). One the backend does not list (404) is left out.
     */
    async getDropDowns(signal?: AbortSignal): Promise<DropDownLists> {
      const lists: DropDownLists = {};
      await Promise.all(
        DROP_DOWN_NAMES.map(async (name) => {
          const { set, key } = DROP_DOWN_CONFIG[name];
          try {
            const body = await client.get<PublicConfigurationBody>(
              `public-configuration/${encodeURIComponent(set)}/${encodeURIComponent(key)}`,
              { signal },
            );
            const entries = toDropDownEntries(body);
            if (entries) lists[name] = entries;
          } catch (error) {
            if (!(isApiError(error) && error.status === 404)) throw error;
          }
        }),
      );
      return lists;
    },

    /** The state's switches, from public configuration. A switch with no row (404) is off. */
    async getFilingSettings(signal?: AbortSignal): Promise<FilingSettings> {
      const read = async ({ set, key }: { set: string; key: string }): Promise<boolean> => {
        try {
          const body = await client.get<PublicConfigurationBody>(
            `public-configuration/${encodeURIComponent(set)}/${encodeURIComponent(key)}`,
            { signal },
          );
          return toConfigBoolean(body);
        } catch (error) {
          if (isApiError(error) && error.status === 404) return false;
          throw error;
        }
      };
      /* Each switch on its own: one that cannot be read is off, and leaves the other as the
         backend has it. Only when none can be read does the whole read fail, so the caller
         tries again later (`useFilingSettings`). */
      const [nativelyDigital, paperSigningConfirmation] = await Promise.allSettled([
        read(NATIVELY_DIGITAL_CONFIG),
        read(PAPER_SIGNING_CONFIRMATION_CONFIG),
      ]);
      if (nativelyDigital.status === "rejected" && paperSigningConfirmation.status === "rejected") {
        throw nativelyDigital.reason;
      }
      const on = (result: PromiseSettledResult<boolean>) =>
        result.status === "fulfilled" && result.value;
      return {
        nativelyDigital: on(nativelyDigital),
        paperSigningConfirmation: on(paperSigningConfirmation),
      };
    },

    /** A saved document's file, as the backend streams it (inline, with its own type). */
    async getDocumentFile(
      caseId: string,
      caseDocumentId: string,
      signal?: AbortSignal,
    ): Promise<Blob> {
      const file = await client.get<Blob>(
        `cases/${encodeURIComponent(caseId)}/case-documents/${encodeURIComponent(caseDocumentId)}/stream`,
        { signal, responseType: "blob" },
      );
      if (!(file instanceof Blob)) throw unexpected("document file");
      return file;
    },

    /** Add a complainant, an accused or a witness (creating the case on its first save). */
    async addParty(
      caseId: string,
      role: PartyRole,
      party: PartyInput | WitnessInput,
    ): Promise<AddedParty> {
      const body = await client.post<ParticipantBody>(
        `cases/${encodeURIComponent(caseId)}/${role}`,
        party,
      );
      if (typeof body?.case_participant_id !== "string") throw unexpected("participant");
      return {
        participantId: body.case_participant_id,
        institutionId: typeof body.institution_id === "string" ? body.institution_id : null,
      };
    },

    async updateParticipant(
      caseId: string,
      caseParticipantId: string,
      patch: ParticipantPatch,
    ): Promise<void> {
      await client.patch(
        `cases/${encodeURIComponent(caseId)}/case-participants/${encodeURIComponent(caseParticipantId)}`,
        patch,
      );
    },

    /** Remove a party; the backend renumbers the rest of the role. */
    async removeParticipant(caseId: string, caseParticipantId: string): Promise<void> {
      await client.delete(
        `cases/${encodeURIComponent(caseId)}/case-participants/${encodeURIComponent(caseParticipantId)}`,
      );
    },

    /**
     * Approved advocates whose name or bar number contains `query`. The backend refuses
     * fewer than `ADVOCATE_SEARCH_MIN_LENGTH` characters, so a shorter query is not sent.
     */
    async searchAdvocates(query: string, signal?: AbortSignal): Promise<FoundAdvocate[]> {
      const q = query.trim();
      if (q.length < ADVOCATE_SEARCH_MIN_LENGTH) return [];
      const body = await client.get<Page<AdvocateSearchRow>>(
        `advocates?search=${encodeURIComponent(q)}`,
        { signal },
      );
      if (!Array.isArray(body?.results)) throw unexpected("advocate search");
      return body.results.flatMap((r) =>
        typeof r?.id === "string"
          ? [
              {
                id: r.id,
                name: String(r.name ?? ""),
                barNumber: String(r.bar_registration_id ?? ""),
              },
            ]
          : [],
      );
    },

    /** Put an advocate on the case for these parties: one representation per client. */
    async addAdvocate(
      caseId: string,
      advocateId: string,
      clientParticipantIds: string[],
    ): Promise<string[]> {
      const body = await client.post<AdvocateCreatedBody>(
        `cases/${encodeURIComponent(caseId)}/advocates`,
        {
          advocate_id: advocateId,
          client_participant_ids: clientParticipantIds,
        },
      );
      const ids = body?.representation_ids;
      if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) {
        throw unexpected("advocate");
      }
      return ids;
    },

    /** End a representation. The backend keeps the row as the record of who acted when. */
    async endRepresentation(caseId: string, representationId: string): Promise<void> {
      await client.delete(
        `cases/${encodeURIComponent(caseId)}/representations/${encodeURIComponent(representationId)}`,
      );
    },

    /** Put a PoA holder on the case, with one mandate per party they act for. */
    async addPoaHolder(caseId: string, holder: PoaHolderInput): Promise<AddedPoaHolder> {
      const body = await client.post<PoaHolderCreatedBody>(
        `cases/${encodeURIComponent(caseId)}/poa-holders`,
        holder,
      );
      const ids = body?.poa_mandate_ids;
      if (
        typeof body?.case_participant_id !== "string" ||
        !Array.isArray(ids) ||
        !ids.every((id) => typeof id === "string")
      ) {
        throw unexpected("PoA holder");
      }
      return { participantId: body.case_participant_id, mandateIds: ids };
    },

    /** Revoke a mandate. Revoking a holder's last one takes the holder off the case too. */
    async revokePoaMandate(caseId: string, mandateId: string): Promise<void> {
      await client.delete(
        `cases/${encodeURIComponent(caseId)}/poa-mandates/${encodeURIComponent(mandateId)}`,
      );
    },

    /**
     * Add a cheque, return memo or demand notice to the case (creating the case on the
     * first save). The ordinal is assigned by the backend, one per evidence type.
     */
    async addEvidence(
      caseId: string,
      input: {
        evidenceType: EvidenceType;
        evidenceInfo: EvidenceInfo;
        caseDocumentId?: string | null;
      },
      signal?: AbortSignal,
    ): Promise<SavedEvidence> {
      const body: Record<string, unknown> = {
        evidence_type: input.evidenceType,
        evidence_info: input.evidenceInfo,
      };
      // Left out when there is no linked document yet; a scan can be attached later.
      if (input.caseDocumentId != null) body.case_document_id = input.caseDocumentId;
      return toSavedEvidence(
        await client.post<CaseEvidenceBody>(`cases/${encodeURIComponent(caseId)}/evidence`, body, {
          signal,
        }),
      );
    },

    /**
     * Change an evidence row's fields, its linked document, or both. Pass `caseDocumentId:
     * null` to unlink a document; leave it out to keep the current link.
     */
    async updateEvidence(
      caseId: string,
      caseEvidenceId: string,
      patch: { evidenceInfo?: EvidenceInfo; caseDocumentId?: string | null },
      signal?: AbortSignal,
    ): Promise<SavedEvidence> {
      const body: Record<string, unknown> = {};
      if (patch.evidenceInfo !== undefined) body.evidence_info = patch.evidenceInfo;
      if (patch.caseDocumentId !== undefined) body.case_document_id = patch.caseDocumentId;
      return toSavedEvidence(
        await client.patch<CaseEvidenceBody>(
          `cases/${encodeURIComponent(caseId)}/case-evidence/${encodeURIComponent(caseEvidenceId)}`,
          body,
          { signal },
        ),
      );
    },

    /** Remove an evidence row from the case. */
    async deleteEvidence(caseId: string, caseEvidenceId: string): Promise<void> {
      await client.delete(
        `cases/${encodeURIComponent(caseId)}/case-evidence/${encodeURIComponent(caseEvidenceId)}`,
      );
    },

    /**
     * Replace a case-details section (jurisdiction_limitation, adr_other_prayer), creating
     * the case on the first save. The whole section object is sent; it replaces what was
     * stored, so re-saving is idempotent.
     */
    async saveDetails(
      caseId: string,
      section: string,
      data: Record<string, unknown>,
      signal?: AbortSignal,
    ): Promise<void> {
      await client.put(
        `cases/${encodeURIComponent(caseId)}/details/${encodeURIComponent(section)}`,
        data,
        { signal },
      );
    },

    /**
     * Replace the case's sworn affidavit (its own endpoint, spec 0021 §5.4), creating the
     * case on the first save. A blank affidavit is refused by the backend.
     */
    async saveAffidavit(caseId: string, affidavit: string, signal?: AbortSignal): Promise<void> {
      await client.put(`cases/${encodeURIComponent(caseId)}/affidavit`, { affidavit }, { signal });
    },

    /**
     * Run the completeness check (spec 0021 §6.3). Returns whether the filing is ready to
     * sign and, when it is not, every missing piece with the field it is reported against.
     */
    async validateCase(caseId: string, signal?: AbortSignal): Promise<ValidationResult> {
      const body = await client.post<{ is_valid?: unknown; errors?: unknown }>(
        `cases/${encodeURIComponent(caseId)}/validate`,
        undefined,
        { signal },
      );
      const errors: ValidationError[] = Array.isArray(body?.errors)
        ? body.errors.flatMap((e) =>
            e &&
            typeof e === "object" &&
            typeof (e as ValidationError).field === "string" &&
            typeof (e as ValidationError).message === "string"
              ? [{ field: (e as ValidationError).field, message: (e as ValidationError).message }]
              : [],
          )
        : [];
      return { isValid: body?.is_valid === true, errors };
    },

    /**
     * The complaint PDF, rendered from the saved case on every call (nothing is stored).
     * An incomplete case is refused with 400 E07005; errors come back as JSON, which the
     * client turns into an `ApiError` before any body is read as a file.
     */
    async getComplaintPdf(caseId: string, signal?: AbortSignal): Promise<Blob> {
      const pdf = await client.get<Blob>(`cases/${encodeURIComponent(caseId)}/complaint-pdf`, {
        signal,
        responseType: "blob",
        headers: { accept: "application/pdf, application/json" },
        timeoutMs: PDF_TIMEOUT_MS,
      });
      if (!(pdf instanceof Blob) || !pdf.type.includes("pdf")) throw unexpected("complaint PDF");
      return pdf;
    },

    /** Freeze the case for signing: `DRAFT_IN_PROGRESS` → `PENDING_SIGN`. */
    async submitForSigning(caseId: string): Promise<void> {
      await client.post(`cases/${encodeURIComponent(caseId)}/submit-for-signing`);
    },

    /** The open signing package; a 404 means there is none, which is not a failure here. */
    async getSigningPackage(caseId: string, signal?: AbortSignal): Promise<SigningPackage | null> {
      try {
        return toSigningPackage(
          await client.get<SigningPackageResponse>(
            `cases/${encodeURIComponent(caseId)}/complaint-pdf/signing`,
            { signal },
          ),
        );
      } catch (error) {
        if (isNoSigningPackage(error)) return null;
        throw error;
      }
    },

    /** Prepare (or fetch again) the signing copy: 201 the first time in a round, then 200. */
    async prepareSigningPackage(caseId: string): Promise<SigningPackage> {
      return toSigningPackage(
        await client.post<SigningPackageResponse>(
          `cases/${encodeURIComponent(caseId)}/complaint-pdf`,
          {},
          { timeoutMs: PDF_TIMEOUT_MS },
        ),
      );
    },

    /** Record a completed e-signature; the backend checks it was made on the current copy. */
    async recordSignature(
      caseId: string,
      caseParticipantId: string,
      signedFileId: string,
    ): Promise<void> {
      await client.post(
        `cases/${encodeURIComponent(caseId)}/participants/${encodeURIComponent(caseParticipantId)}/sign`,
        { signature_document_id: signedFileId },
      );
    },

    /** Back to `DRAFT_IN_PROGRESS`: signatures cleared, the package and its files dropped. */
    async returnToDraft(caseId: string, reason: string): Promise<void> {
      await client.post(`cases/${encodeURIComponent(caseId)}/return-to-draft`, { reason });
    },

    /** `PENDING_SIGN` on paper instead; refused (E07044) once anyone has e-signed. */
    async switchToPaperSigning(caseId: string): Promise<void> {
      await client.post(`cases/${encodeURIComponent(caseId)}/signing-option/physical`);
    },

    /** The copy signed on paper; the backend texts every signatory a link and code. */
    async uploadPaperSignedCopy(
      caseId: string,
      file: Blob,
      fileName: string,
      reason: PaperFallbackReason,
      note?: string,
    ): Promise<SigningPackage> {
      const form = new FormData();
      form.append("file", file, fileName);
      form.append("reason", PAPER_REASON_CODES[reason]);
      const said = note?.trim();
      if (said) form.append("reason_note", said);
      return toSigningPackage(
        await client.post<SigningPackageResponse>(
          `cases/${encodeURIComponent(caseId)}/complaint-pdf/physical-upload`,
          form,
          { timeoutMs: UPLOAD_TIMEOUT_MS },
        ),
      );
    },

    /** Text one signatory who has not confirmed their link and a new code again. */
    async resendPaperConfirmation(caseId: string, caseParticipantId: string): Promise<void> {
      await client.post(`cases/${encodeURIComponent(caseId)}/physical-sign/resend`, {
        case_participant_id: caseParticipantId,
      });
    },

    /** A signatory's code, from their link; the last one moves the case on to payment. */
    async confirmPaperSignature(caseId: string, token: string, otp: string): Promise<void> {
      await client.post(`cases/${encodeURIComponent(caseId)}/physical-sign/confirm`, {
        token,
        otp,
      });
    },

    /** The parties, advocates and PoA mandates on the case, as the backend holds them. */
    async getCase(caseId: string): Promise<CaseRead> {
      const body = await client.get<Partial<CaseRead>>(`cases/${encodeURIComponent(caseId)}`);
      if (
        !Array.isArray(body?.participants) ||
        !Array.isArray(body.representations) ||
        !Array.isArray(body.poa_mandates)
      ) {
        throw unexpected("case");
      }
      return {
        participants: body.participants,
        representations: body.representations,
        poa_mandates: body.poa_mandates,
        // Read leniently: a missing list is nothing saved, not a broken case.
        evidence: Array.isArray(body.evidence) ? body.evidence : [],
        details: detailSections(body.details),
        affidavit: typeof body.affidavit === "string" ? body.affidavit : null,
        ...(isCaseStatus(body.status) ? { status: body.status } : {}),
        ...(typeof body.filed_at === "string" ? { filed_at: body.filed_at } : {}),
      };
    },

    /**
     * The caller's own cases in these statuses, every page. `created_by=me` is the only
     * filter the backend takes, so a party who did not start the case is not listed yet.
     */
    /** Without `created_by`, the backend lists every case the caller is involved in. */
    async listCases(
      statuses: readonly CaseStatus[],
      signal?: AbortSignal,
      scope: CaseListScope = "mine",
    ): Promise<CaseSummary[]> {
      const query = new URLSearchParams(scope === "mine" ? { created_by: "me" } : {});
      if (statuses.length) query.set("status", statuses.join(","));
      const cases: CaseSummary[] = [];
      for (let page = 1; page <= MAX_LIST_PAGES; page++) {
        query.set("page", String(page));
        const body = await client.get<Page<CaseListItem>>(`cases?${query}`, { signal });
        if (!Array.isArray(body?.results)) throw unexpected("cases list");
        for (const row of body.results) {
          const summary = toCaseSummary(row);
          if (summary) cases.push(summary);
        }
        if (!body.next) break;
      }
      return cases.sort(newestFirst);
    },
  } satisfies Partial<CaseFilingRepository>;
}
