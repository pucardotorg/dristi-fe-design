/**
 * The e-filing sandbox, in this browser. Design owns this file.
 *
 *   - Drafts: one database (`dristi-efiling`), two stores: `drafts` (each draft, indexed
 *     by `updatedAt`) and `files` (upload bytes + metadata). Blobs are stored as-is, so
 *     uploads survive reloads and are never base64-inflated. Databases created before the
 *     profile moved to the signed-in account still hold an unused `profile` store. Where
 *     the filer is in a draft (last step, steps opened, notices dismissed) is not kept
 *     here: it is a UI preference in localStorage (`../draft-progress.ts`), and deleting a
 *     draft removes it too.
 *   - The backend case (`SandboxCaseFiling`): answers `CaseFilingRepository` the way
 *     dristi-be does, so every step saves and reads back with no backend. Like the backend
 *     it opens a draft session on `startDraft`, creates the case on the first save,
 *     renumbers a role when a party leaves, takes a party's PoA mandates and
 *     representations off with them, and refuses what the backend refuses with the same
 *     `ApiError`s (status and registered code), so `caseFilingErrorMessage` reads either.
 *     `validateCase` runs a shorter check than the backend's: who is on the case, the three
 *     evidence rows, both details sections and the affidavit. Signing works as on the
 *     backend: `submitForSigning` freezes the case (every save is then refused, E07001)
 *     until `returnToDraft`; the package lists each complainant and PoA holder with a box
 *     on page 3, and each recorded signature becomes the current copy. A paper signing's
 *     confirmation OTP (`sendSigningOtp`) is never sent: any 6 digits confirms. The complaint PDF
 *     is one sample file for every case, and no PDF is signed or stored. Storage is passed in
 *     (`CaseStore`): IndexedDB here (`dristi-efiling-cases`), memory in tests. Calls run one
 *     at a time, so steps saving together cannot overwrite each other's changes.
 */

import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from "idb";

import { ApiError } from "@/lib/api";
import { getAuthService } from "@/lib/auth";
import { IS_SANDBOX } from "@/lib/data/source";

import { migrateDraft } from "../blank";
import { isDemoDraftId } from "../demo-drafts";
import { builtInDropDowns } from "../drop-downs";
import { withoutCaseDocuments } from "../draft-documents";
import { progressKey, progressOf, type StoredDraft } from "../draft-progress";
import type { EvidenceType } from "../evidence";
import { JURISDICTION_SECTION } from "../case-details-read";
import { policeStationsFor, policeStationsNear } from "../options";
import { sameMobile } from "../selectors";
import type {
  BankBranch,
  PinArea,
  CaseStatus,
  CaseListScope,
  CaseRole,
  CaseSummary,
  DropDownLists,
  FilingSettings,
  FilingDraft,
  PackagePlaceholder,
  PackageSignatory,
  PaperFallbackReason,
  SigningPackage,
} from "../types";
import type { ValidationError, ValidationResult } from "../validation";
import {
  ADVOCATE_SEARCH_MIN_LENGTH,
  DROP_DOWN_NAMES,
  newestFirst,
  type AddedParty,
  type AddedPoaHolder,
  type AddressInput,
  type AddressRead,
  type CaseDocumentMeta,
  type CaseDocumentPatch,
  type CaseDocumentRead,
  type CaseDocumentType,
  type CaseRead,
  type ContactLists,
  type EvidenceInfo,
  type EvidenceRead,
  type FoundAdvocate,
  type InstitutionInput,
  type InstitutionRead,
  type ParticipantPatch,
  type ParticipantRead,
  type ParticipantRole,
  type PartyInput,
  type PartyRole,
  type PersonInput,
  type PoaHolderInput,
  type PoaMandateRead,
  type RepresentationRead,
  type SavedEvidence,
  type UploadedCaseDocument,
  type WitnessInput,
} from "./cases-api";
import type {
  CaseFilingRepository,
  Corrections,
  CorrectionsSubmitResult,
  FilingRepository,
  NewEvidence,
  ReturnedFiling,
  StoredFile,
} from "./repository";
import { CASE_TYPE } from "../options";
import { getRepository as getTasksRepository } from "@/lib/tasks/data";

const DB_NAME = "dristi-efiling";
const DB_VERSION = 1;

/**
 * A draft as the store holds it. `owner` is the mobile number of the account that saved it,
 * so one browser shared by several accounts lists each only their own. Missing on drafts
 * saved before it was kept, and on sample drafts: those list for every account until one
 * of them saves the draft and so claims it.
 */
type DraftRecord = StoredDraft & { owner?: string };

interface FilingDB extends DBSchema {
  drafts: {
    key: string;
    value: DraftRecord;
    indexes: { updatedAt: string };
  };
  files: {
    key: string;
    value: StoredFile;
  };
}

let dbPromise: Promise<IDBPDatabase<FilingDB>> | null = null;

/** Let this page's connection go, so the next call opens a fresh one. */
function release() {
  void dbPromise?.then((database) => database.close()).catch(() => undefined);
  dbPromise = null;
}

/**
 * Open the drafts database. `version` is ours (`DB_VERSION`), or `undefined` for whatever
 * this browser already has.
 *
 * Stores are created only when missing, so raising `DB_VERSION` to add one upgrades a
 * browser on an older version instead of failing on the stores it already has.
 */
function openDrafts(version: number | undefined): Promise<IDBPDatabase<FilingDB>> {
  return openDB<FilingDB>(DB_NAME, version, {
    upgrade(database) {
      if (!database.objectStoreNames.contains("drafts")) {
        const drafts = database.createObjectStore("drafts", { keyPath: "id" });
        drafts.createIndex("updatedAt", "updatedAt");
      }
      if (!database.objectStoreNames.contains("files")) {
        database.createObjectStore("files", { keyPath: "id" });
      }
    },
    // Another tab is opening a newer version: let go, so it isn't left waiting.
    blocking: release,
    // The browser closed the connection (storage cleared, for one): reopen on the next call.
    terminated: () => {
      dbPromise = null;
    },
  });
}

/**
 * This browser can hold the database at a newer version than ours: another branch on the
 * same origin raised it. Unlike the demo-only stores, drafts and files are the filer's work
 * in every build, so it is never deleted: it is opened at the version it has, which still
 * holds both stores (every version has had them).
 */
async function openKeepingNewer(): Promise<IDBPDatabase<FilingDB>> {
  try {
    return await openDrafts(DB_VERSION);
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "VersionError")) throw error;
    const database = await openDrafts(undefined);
    const names = database.objectStoreNames;
    if (!names.contains("drafts") || !names.contains("files")) {
      database.close();
      throw error;
    }
    return database;
  }
}

function db(): Promise<IDBPDatabase<FilingDB>> {
  dbPromise ??= openKeepingNewer().catch((error: unknown) => {
    dbPromise = null; // let the next call try again rather than fail for the page's life
    throw error;
  });
  return dbPromise;
}

/**
 * Migrate one stored draft, or leave it out of the list.
 *
 * `migrateDraft` handles every shape this branch knows about, but drafts on disk are
 * written by whichever branch ran last on this origin, and the next one is not
 * predictable. A record it cannot make sense of is dropped from the listing instead of
 * throwing: the queue then shows the drafts it *can* read, rather than one bad row
 * taking the whole filings screen down with it.
 */
function readable(record: DraftRecord): FilingDraft | null {
  // The owner is the store's bookkeeping, not part of the draft.
  const stored: DraftRecord = { ...record };
  delete stored.owner;
  try {
    // A record saved while progress was kept apart lacks the deprecated progress fields:
    // they get their defaults (progress itself is read by `useDraftProgress`). One saved
    // before documents moved to the case still names them: they are read from the case.
    return withoutCaseDocuments(migrateDraft({ ...stored, ...progressOf(stored, null) }));
  } catch (err) {
    console.warn("[filing] skipping a draft this build cannot read", record?.id, err);
    return null;
  }
}

/** The signed-in account's mobile number, or `null` when no one is signed in. */
async function signedInMobile(): Promise<string | null> {
  try {
    return (await getAuthService().getCurrentAccount()).mobile || null;
  } catch {
    return null;
  }
}

/**
 * Whether the drafts list shows this draft: not a demo filing the sandbox seeded (outside
 * the sandbox, where seeding has stopped but the rows are still in this browser), and
 * listed for this account (`listsFor`).
 */
export function listsDraft(
  record: { id: string; owner?: string },
  mobile: string | null,
  sandbox: boolean = IS_SANDBOX,
): boolean {
  if (!sandbox && isDemoDraftId(record.id)) return false;
  return listsFor(record.owner, mobile);
}

/** Whether `mobile`'s account may list this draft: its own, or one no account has claimed. */
export function listsFor(owner: string | undefined, mobile: string | null): boolean {
  if (!owner) return true;
  return mobile !== null && sameMobile(owner, mobile);
}

export class IndexedDbFilingRepository implements FilingRepository {
  async listDrafts(): Promise<FilingDraft[]> {
    const [all, mobile] = await Promise.all([
      (await db()).getAllFromIndex("drafts", "updatedAt"),
      signedInMobile(),
    ]);
    // newest first
    return all
      .reverse()
      .filter((record) => listsDraft(record, mobile))
      .map(readable)
      .filter((d): d is FilingDraft => d !== null);
  }

  async getDraft(id: string): Promise<FilingDraft | null> {
    const draft = await (await db()).get("drafts", id);
    // Drafts written by an earlier shape of the form are still on this person's disk.
    return draft ? readable(draft) : null;
  }

  async putDraft(draft: FilingDraft): Promise<void> {
    const database = await db();
    // Keep the owner it has; ask who is signed in only for a draft no one has claimed yet,
    // so the autosave on every edit does not call the backend.
    const owner = (await database.get("drafts", draft.id))?.owner ?? (await signedInMobile());
    // A draft with a backend case keeps no document information here: the case has it.
    const record: DraftRecord = withoutCaseDocuments(draft);
    await database.put("drafts", owner ? { ...record, owner } : record);
  }

  async deleteDraft(id: string): Promise<void> {
    await (await db()).delete("drafts", id);
    try {
      window.localStorage.removeItem(progressKey(id));
    } catch {
      // Nothing was saved there.
    }
  }

  async putFile(file: StoredFile): Promise<void> {
    await (await db()).put("files", file);
  }

  async getFile(id: string): Promise<StoredFile | null> {
    return (await (await db()).get("files", id)) ?? null;
  }

  async deleteFile(id: string): Promise<void> {
    await (await db()).delete("files", id);
  }

  async deleteFiles(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const tx = (await db()).transaction("files", "readwrite");
    await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
  }
}

/* ─────────────────────────────── The backend case ───────────────────────────────── */

/** A document on the case: what the backend keeps beside the file (the bytes stay local). */
export type SandboxDocument = {
  case_document_id: string;
  document_type: CaseDocumentType;
  case_participant_id: string | null;
  case_evidence_id: string | null;
  is_digital: boolean | null;
  display_name: string | null;
  /** Missing on documents stored before the sandbox kept them. */
  file_name?: string;
  file_size?: number;
  /** The uploaded file, which `getDocumentFile` streams back. Missing on older documents. */
  file?: Blob;
};

/** One case as the sandbox stores it. */
export type SandboxCase = {
  caseId: string;
  /** False from `startDraft` until the first save, as the backend creates cases lazily. */
  created: boolean;
  participants: ParticipantRead[];
  representations: RepresentationRead[];
  poaMandates: PoaMandateRead[];
  evidence: EvidenceRead[];
  details: Record<string, Record<string, unknown>>;
  affidavit: string | null;
  documents: SandboxDocument[];
  /** `PENDING_SIGN` once frozen for signing; missing means a draft (cases stored before). */
  status?: "DRAFT_IN_PROGRESS" | "PENDING_SIGN";
  /** How many times the case has been frozen for signing. */
  signingRound?: number;
  /** The open signing package, while frozen. */
  signing?: SigningPackage | null;
  /** How this round is signed; missing means digitally. Set back with every new round. */
  signingOption?: "DIGITAL" | "PHYSICAL";
  /**
   * The mobile number of the account that started it, which is whose list it is on.
   * Missing on cases stored before the list: they show for every account.
   */
  createdBy?: string;
  /** ISO times; missing on cases stored before the list, which then sort last. */
  createdAt?: string;
  updatedAt?: string;
};

/** The sample PDF the sandbox shows for every complaint: no PDF is rendered here. */
const SAMPLE_COMPLAINT_PDF = "/case-file/01-complaint.pdf";
/** The ids `sample-drafts.ts` seeds its drafts under. */
const SAMPLE_DRAFT_PREFIX = "sample-draft-";

async function fetchSampleComplaint(): Promise<Blob> {
  const response = await fetch(SAMPLE_COMPLAINT_PDF);
  if (!response.ok) throw refused(500, "The complaint PDF could not be built.", "E04011");
  return response.blob();
}

/** Where the sandbox keeps its cases. */
export type CaseStore = {
  get(caseId: string): Promise<SandboxCase | undefined>;
  put(record: SandboxCase): Promise<void>;
  list(): Promise<SandboxCase[]>;
};

/** The signed-in person, for a party added as `self`; `null` when unknown. */
export type SandboxAccount = { name: string; mobile: string } | null;

/** Approved advocates the sandbox's search finds. Demo names, not real enrolments. */
export const SANDBOX_ADVOCATES: readonly FoundAdvocate[] = [
  { id: "sandbox-adv-anjali-nair", name: "Anjali Nair", barNumber: "K/1188/2011" },
  { id: "sandbox-adv-thomas-kurian", name: "Thomas Kurian", barNumber: "K/2204/2015" },
  { id: "sandbox-adv-meera-pillai", name: "Meera Pillai", barNumber: "K/0941/2009" },
  { id: "sandbox-adv-joseph-mathew", name: "Joseph Mathew", barNumber: "K/0876/2007" },
  { id: "sandbox-adv-sreeja-menon", name: "Sreeja Menon", barNumber: "K/1532/2013" },
];

/** The backend's upload limit. */
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Scans: their evidence row points at them, never the other way round (E07031). */
const SCANS: ReadonlySet<CaseDocumentType> = new Set([
  "BOUNCED_CHEQUE",
  "RETURN_MEMO",
  "LEGAL_DEMAND_NOTICE",
]);

const ROLE: Record<PartyRole, ParticipantRole> = {
  complainants: "COMPLAINANT",
  accused: "ACCUSED",
  witnesses: "WITNESS",
};

/** What `validateCase` asks for, as `stepForValidationField` reads the fields. */
const REQUIRED_EVIDENCE: { type: EvidenceType; field: string; message: string }[] = [
  { type: "CHEQUE", field: "evidence.cheque", message: "Add the dishonoured cheque." },
  { type: "RETURN_MEMO", field: "evidence.return_memo", message: "Add the cheque return memo." },
  {
    type: "LEGAL_DEMAND_NOTICE",
    field: "evidence.legal_demand_notice",
    message: "Add the legal demand notice.",
  },
];
const REQUIRED_DETAILS: { section: string; message: string }[] = [
  { section: "jurisdiction_limitation", message: "Fill in jurisdiction and limitation." },
  { section: "adr_other_prayer", message: "Fill in ADR, other details and prayer." },
];

/* ─────────────────────────────────── Errors ─────────────────────────────────────── */

function refused(status: number, message: string, code?: string): ApiError {
  return new ApiError({ kind: "http", status, message, code: code ?? null });
}

const notFound = (what: string) => refused(404, `No ${what} with that id.`);

/* ────────────────────────────── Backend → read shapes ───────────────────────────── */

function newId(): string {
  return crypto.randomUUID();
}

function addressRead(a: Partial<AddressInput>): AddressRead {
  return {
    address_id: newId(),
    line1: a.line1 ?? null,
    city: a.city ?? null,
    district: a.district ?? null,
    state: a.state ?? null,
    pincode: a.pincode ?? null,
    police_station: a.police_station ?? null,
  };
}

function listsRead(lists: ContactLists) {
  return {
    mobile_numbers: [...(lists.mobile_numbers ?? [])],
    email_addresses: [...(lists.email_addresses ?? [])],
    addresses: (lists.addresses ?? []).map(addressRead),
  };
}

/**
 * PAN, CIN and the skip declaration are kept only for a complainant, and the contacts-unknown
 * declaration only for an accused, as the backend does.
 */
function institutionRead(
  i: Omit<InstitutionInput, keyof ContactLists>,
  lists: ContactLists,
  complainant: boolean,
): InstitutionRead {
  return {
    entity_name: i.entity_name,
    entity_type: i.entity_type ?? "",
    pan: complainant ? (i.pan ?? null) : null,
    cin: complainant ? (i.cin ?? null) : null,
    pan_cin_skip_declared: complainant ? !!i.pan_cin_skip_declared : null,
    // The contacts-unknown declaration is the accused institution's own (ACC-6/7).
    contact_details_unknown_declared: complainant ? null : !!i.contact_details_unknown_declared,
    ...listsRead(lists),
  };
}

/** A ten-digit Indian mobile as the backend stores it. */
function e164(mobile: string): string {
  return /^\d{10}$/.test(mobile) ? `+91${mobile}` : mobile;
}

type AnyInput = (PartyInput | WitnessInput | PoaHolderInput) & {
  self?: true;
  person?: PersonInput;
  institution?: InstitutionInput;
  institution_id?: string;
  designation?: string;
  permanent_address?: Partial<AddressInput>;
  is_party_in_person?: boolean;
  poa_given?: boolean;
  resides_within_jurisdiction?: boolean;
  contact_details_unknown_declared?: true;
  party_in_person_affidavit?: string;
  side?: WitnessInput["side"];
  what_will_witness_prove?: string;
};

function participantRead(
  input: AnyInput,
  role: ParticipantRole,
  ordinal: number,
  account: SandboxAccount,
  sharedInstitution: Pick<ParticipantRead, "institution_id" | "institution"> | null,
): ParticipantRead {
  // As `self`, the backend takes its own record of the filer: their name and mobile.
  const person: PersonInput | undefined =
    input.person ?? (input.self ? { name: account?.name ?? "" } : undefined);
  const lists = listsRead(input);
  if (input.self && lists.mobile_numbers.length === 0 && account?.mobile) {
    lists.mobile_numbers = [e164(account.mobile)];
  }
  const institution = input.institution
    ? {
        institution_id: newId(),
        institution: institutionRead(input.institution, input.institution, role === "COMPLAINANT"),
      }
    : sharedInstitution;
  return {
    case_participant_id: newId(),
    person_id: person ? newId() : null,
    institution_id: institution?.institution_id ?? null,
    role,
    ordinal,
    name_at_filing: person?.name ?? null,
    gender_at_filing: person?.gender ?? null,
    age_at_filing: person?.age ?? null,
    designation_at_filing: input.designation ?? null,
    institution: institution ? structuredClone(institution.institution) : null,
    disability_status: person?.disability_status ?? null,
    ...lists,
    permanent_address: input.permanent_address ? addressRead(input.permanent_address) : null,
    is_party_in_person: input.is_party_in_person ?? false,
    // As the backend keeps it: an individual complainant's answer, nobody else's.
    poa_given: role === "COMPLAINANT" && !institution ? (input.poa_given ?? null) : null,
    resides_within_jurisdiction:
      role === "ACCUSED" ? (input.resides_within_jurisdiction ?? null) : null,
    contact_details_unknown_declared: !!input.contact_details_unknown_declared,
    party_in_person_affidavit: input.party_in_person_affidavit ?? null,
    additional_details: structuredClone(input.additional_details ?? {}),
    witness:
      role === "WITNESS" && input.side
        ? {
            side: input.side,
            what_will_witness_prove: input.what_will_witness_prove ?? null,
            additional_details: structuredClone(input.additional_details ?? {}),
          }
        : null,
    updated_at: new Date().toISOString(),
  };
}

/** Visible text in the rich-text editor's output. */
function hasVisibleText(html: string): boolean {
  return (
    html
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/g, " ")
      .trim().length > 0
  );
}

function renumber(c: SandboxCase, role: ParticipantRole) {
  c.participants
    .filter((p) => p.role === role)
    .sort((a, b) => a.ordinal - b.ordinal)
    .forEach((p, i) => {
      p.ordinal = i + 1;
    });
}

function nextOrdinal<T extends { ordinal: number }>(rows: T[]): number {
  return rows.reduce((max, r) => Math.max(max, r.ordinal), 0) + 1;
}

const holdsEvidence = (id: string) => (c: SandboxCase) =>
  c.evidence.some((e) => e.case_evidence_id === id);

function emptyCase(caseId: string): SandboxCase {
  return {
    caseId,
    created: false,
    participants: [],
    representations: [],
    poaMandates: [],
    evidence: [],
    details: {},
    affidavit: null,
    documents: [],
  };
}

/** The party name of the first participant in a role: the institution's, when there is one. */
function firstPartyName(c: SandboxCase, role: ParticipantRole): string {
  const first = c.participants
    .filter((p) => p.role === role)
    .sort((a, b) => a.ordinal - b.ordinal)[0];
  return (first?.institution?.entity_name || first?.name_at_filing || "").trim();
}

/** A sandbox case as the cases list shows it, built the way `CaseListItemSerializer` is. */
function sandboxSummary(c: SandboxCase): CaseSummary {
  const complainant = firstPartyName(c, "COMPLAINANT");
  const accused = firstPartyName(c, "ACCUSED");
  const cause = c.details[JURISDICTION_SECTION]?.cause_of_action_date;
  // Cases stored before the list have no times; the epoch sorts them last.
  const updatedAt = c.updatedAt ?? c.createdAt ?? new Date(0).toISOString();
  return {
    id: c.caseId,
    caseType: "s138",
    status: c.status ?? "DRAFT_IN_PROGRESS",
    partyTitle: complainant && accused ? `${complainant} vs ${accused}` : null,
    causeOfActionDate: typeof cause === "string" && cause ? cause : null,
    createdAt: c.createdAt ?? updatedAt,
    updatedAt,
    // The sandbox's cases never leave signing, so none has been filed or registered.
    filedAt: null,
    caseNumber: null,
  };
}

/**
 * The signed-in person's view of a case, as the backend's involved list reports it. The
 * sandbox knows two parts, both on the filing side from the first draft: who started it
 * (`createdBy`), and a complainant or PoA holder whose first mobile number is theirs. Its
 * advocates are demo records with no account, so none is matched. Its cases never reach
 * payment, so nothing is due.
 */
function sandboxView(
  c: SandboxCase,
  mobile: string,
): {
  filed: boolean;
  myRole: CaseRole | null;
  summary: Partial<CaseSummary>;
} {
  // Cases stored before the list have no owner and show for every account.
  const filed = !c.createdBy || !mobile || sameMobile(c.createdBy, mobile);
  const mine = new Set(
    !mobile
      ? []
      : c.participants
          .filter(
            (p) =>
              (p.role === "COMPLAINANT" || p.role === "POA_HOLDER") &&
              sameMobile(p.mobile_numbers[0] ?? "", mobile),
          )
          .map((p) => p.case_participant_id),
  );
  const signs = c.participants.filter((p) => mine.has(p.case_participant_id));
  const myRole: CaseRole | null = filed
    ? "FILER"
    : signs.some((p) => p.role === "POA_HOLDER")
      ? "POA_HOLDER"
      : signs.length
        ? "COMPLAINANT"
        : null;
  const pkg = c.status === "PENDING_SIGN" ? (c.signing ?? null) : null;
  return {
    filed,
    myRole,
    summary: {
      myRole,
      filingSide: filed || signs.length > 0,
      signaturesDone: pkg ? pkg.signatories.filter((s) => s.hasSigned).length : null,
      signaturesTotal: pkg ? pkg.signatories.length : null,
      mySignatureOwed:
        !!pkg && pkg.signatories.some((s) => !s.hasSigned && mine.has(s.caseParticipantId)),
      amountDue: null,
    },
  };
}

/* ─────────────────────────────────── The sandbox ────────────────────────────────── */

export class SandboxCaseFiling implements CaseFilingRepository {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly store: CaseStore,
    private readonly account: () => Promise<SandboxAccount> = async () => null,
    /**
     * Whether a paper-signed copy waits for each signer's OTP, as the backend's
     * `ui_efiling.paper_signing_confirmation_on`. Off, as the backend seeds it: the upload
     * signs the complaint.
     */
    private readonly paperSigningConfirmation = false,
  ) {}

  /** Run calls one at a time: each reads, changes and writes a whole case. */
  private serial<T>(work: () => Promise<T>): Promise<T> {
    const run = this.queue.then(work);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Write a changed case, stamped as changed now, as the backend's `updated_at` is. */
  private async save(c: SandboxCase): Promise<void> {
    c.updatedAt = new Date().toISOString();
    await this.store.put(c);
  }

  /** A case for a save: the draft session must exist; the first save creates the case. */
  private async forSave(caseId: string): Promise<SandboxCase> {
    const c = await this.store.get(caseId);
    if (!c) throw notFound("draft");
    if (c.status === "PENDING_SIGN") {
      throw refused(409, "The case is out for signature and cannot be changed.", "E07001");
    }
    c.created = true;
    return c;
  }

  /** A case for a read: 404 until something has been saved, as on the backend. */
  private async forRead(caseId: string): Promise<SandboxCase> {
    const c = await this.store.get(caseId);
    if (!c?.created) throw notFound("case");
    return c;
  }

  /** The case holding a row: 404 when that case has no such row, as the backend's routes under the case answer. */
  private async owner(
    caseId: string,
    what: string,
    holds: (c: SandboxCase) => boolean,
  ): Promise<SandboxCase> {
    const c = await this.store.get(caseId);
    if (!c || !holds(c)) throw notFound(what);
    return c;
  }

  private checkDocumentLinks(
    c: SandboxCase,
    type: CaseDocumentType,
    participantId: string | null | undefined,
    evidenceId: string | null | undefined,
  ) {
    if (participantId && !c.participants.some((p) => p.case_participant_id === participantId)) {
      throw refused(400, "That participant is not on this case.");
    }
    if (!evidenceId) return;
    if (SCANS.has(type)) {
      throw refused(400, "A scan is linked from its evidence row, not on upload.", "E07031");
    }
    const row = c.evidence.find((e) => e.case_evidence_id === evidenceId);
    if (!row) throw refused(400, "No active evidence with that id on the case.", "E07032");
    if (row.evidence_type !== "LEGAL_DEMAND_NOTICE") {
      throw refused(400, "Only a demand notice's papers are linked to its evidence.", "E07030");
    }
  }

  async startDraft(): Promise<{ caseId: string }> {
    const account = await this.account().catch(() => null);
    return this.serial(async () => {
      const caseId = newId();
      const now = new Date().toISOString();
      await this.store.put({
        ...emptyCase(caseId),
        createdBy: account?.mobile || undefined,
        createdAt: now,
        updatedAt: now,
      });
      return { caseId };
    });
  }

  /**
   * The demo returned filings, read from the tasks sandbox so the "Returned from scrutiny"
   * tab shows exactly the same rows it always has (and its "Fix defects" links still
   * resolve to the seeded correction task). The backend path reads the real cases instead;
   * the screen does not know which it got.
   */
  async listReturnedFilings(): Promise<ReturnedFiling[]> {
    const tasksRepo = getTasksRepository();
    const [tasks, cases] = await Promise.all([tasksRepo.listTasks(), tasksRepo.listCases()]);
    const byId = new Map(cases.map((c) => [c.id, c]));
    return tasks
      .filter(
        (task) =>
          task.kind === "returned" &&
          task.returned !== undefined &&
          !!task.draftId &&
          (task.status === "open" || task.status === "draft" || task.status === "ready"),
      )
      .map((task) => {
        const c = byId.get(task.caseId);
        return {
          id: task.caseId,
          filingNumber: c?.stNumber ?? "",
          parties: c?.parties ?? task.title,
          caseType: CASE_TYPE.label,
          defectCount: task.returned?.defects.length ?? 0,
        };
      });
  }

  /**
   * The flagged items of a returned task, read from the tasks sandbox so the correction
   * view shows the same demo defects. The `caseId` is the task's id here (the row id the
   * list handed out); the backend path reads the real case instead.
   */
  async getCorrections(caseId: string): Promise<Corrections | null> {
    const tasks = await getTasksRepository().listTasks();
    const task = tasks.find((t) => t.caseId === caseId);
    if (!task || task.kind !== "returned" || !task.returned) return null;
    const defects = task.returned.defects;
    const toDefect = (defect: (typeof defects)[number]) => ({
      id: String(defect.n),
      // The sandbox has no backend field ref, so inline editing stays off here (the rich
      // sandbox correction demo lives in the tasks-based screen).
      ref: "",
      kind: defect.target.kind === "doc" ? ("document" as const) : ("field" as const),
      label: defect.target.label,
      section: defect.target.sectionLabel,
      reason: null,
      note: defect.note,
      // Only the "keep as filed" answer is modelled here; its reason is the explanation.
      answer: defect.resolution?.reason ?? null,
    });
    return {
      open: task.status === "open",
      round: null,
      comment: "",
      mode: "MARKED",
      flags: defects.filter((d) => d.target.kind === "field").map(toDefect),
      documentIssues: defects.filter((d) => d.target.kind === "doc").map(toDefect),
    };
  }

  /** Keep a flag as filed, recorded on the matching demo defect (by its number). */
  async explainFlag(caseId: string, flagId: string, note: string): Promise<void> {
    if (!note.trim()) throw new Error("Add a note saying why it is right as filed.");
    const tasksRepo = getTasksRepository();
    const tasks = await tasksRepo.listTasks();
    const next = tasks.map((task) =>
      task.caseId === caseId && task.returned
        ? {
            ...task,
            returned: {
              ...task.returned,
              defects: task.returned.defects.map((defect) =>
                String(defect.n) === flagId
                  ? {
                      ...defect,
                      resolution: {
                        how: "kept" as const,
                        reason: note,
                        at: new Date().toISOString(),
                      },
                    }
                  : defect,
              ),
            },
          }
        : task,
    );
    await tasksRepo.putTasks(next);
  }

  /** Submit the answered corrections; refuse an empty one, as the backend does. */
  async submitCorrections(caseId: string): Promise<CorrectionsSubmitResult> {
    const task = (await getTasksRepository().listTasks()).find((t) => t.caseId === caseId);
    const answered = task?.returned?.defects.some((d) => d.resolution) ?? false;
    if (!answered) throw new Error("Answer at least one item before resubmitting.");
    return { caseStatus: "PENDING_SIGN" };
  }

  /** The sandbox correction demo runs through the tasks-based screen, so there is no
   *  document store to write here; validate the inputs and succeed. */
  async replaceDocument(
    caseId: string,
    caseDocumentId: string,
    file: Blob,
  ): Promise<UploadedCaseDocument> {
    if (!caseId || !caseDocumentId || file.size === 0) {
      throw new Error("A replacement file is required.");
    }
    return this.serial(async () => {
      const holds = (c: SandboxCase) =>
        c.documents.some((d) => d.case_document_id === caseDocumentId);
      const c = await this.owner(caseId, "document", holds);
      const doc = c.documents.find((d) => d.case_document_id === caseDocumentId);
      if (!doc) throw notFound("document");
      // As the backend does: the replacement keeps the type and the links, and whatever
      // evidence row pointed at the old file now points at the new one.
      const replacement = newId();
      doc.case_document_id = replacement;
      for (const e of c.evidence) {
        if (e.case_document_id === caseDocumentId) e.case_document_id = replacement;
      }
      await this.store.put(c);
      return { caseId, caseDocumentId: replacement, documentType: doc.document_type };
    });
  }

  /** Source documents in the sandbox come from this browser's own uploads (the slot's file),
   *  not a backend stream, so the preview never asks the repository for one. */
  async openDocument(): Promise<Blob> {
    throw new Error("Document streaming is not available in the sandbox.");
  }

  async listCases(
    statuses: readonly CaseStatus[],
    _signal?: AbortSignal,
    scope: CaseListScope = "mine",
  ): Promise<CaseSummary[]> {
    const account = await this.account().catch(() => null);
    const mobile = account?.mobile ?? "";
    const wanted = new Set(statuses);
    return (await this.store.list())
      .flatMap((c) => {
        if (!c.created) return [];
        const view = sandboxView(c, mobile);
        return view.filed || (scope === "involved" && view.myRole) ? [{ c, view }] : [];
      })
      .map(({ c, view }) => ({ ...sandboxSummary(c), ...view.summary }))
      .filter((s) => !wanted.size || wanted.has(s.status))
      .sort(newestFirst);
  }

  async uploadDocument(
    caseId: string,
    file: Blob,
    fileName: string,
    documentType: CaseDocumentType,
    meta: CaseDocumentMeta = {},
  ): Promise<UploadedCaseDocument> {
    return this.serial(async () => {
      if (file.size > MAX_UPLOAD_BYTES) throw refused(413, "The file is larger than 10 MB.");
      const c = await this.forSave(caseId);
      this.checkDocumentLinks(c, documentType, meta.caseParticipantId, meta.caseEvidenceId);
      const doc: SandboxDocument = {
        case_document_id: newId(),
        document_type: documentType,
        case_participant_id: meta.caseParticipantId ?? null,
        case_evidence_id: meta.caseEvidenceId ?? null,
        is_digital: meta.isDigital ?? null,
        display_name: meta.displayName?.trim() || null,
        file_name: fileName,
        file_size: file.size,
        file,
      };
      c.documents.push(doc);
      await this.save(c);
      return { caseId, caseDocumentId: doc.case_document_id, documentType };
    });
  }

  async updateDocument(
    caseId: string,
    caseDocumentId: string,
    patch: CaseDocumentPatch,
  ): Promise<void> {
    return this.serial(async () => {
      const holds = (c: SandboxCase) =>
        c.documents.some((d) => d.case_document_id === caseDocumentId);
      const c = await this.owner(caseId, "document", holds);
      const doc = c.documents.find((d) => d.case_document_id === caseDocumentId);
      if (!doc) throw notFound("document");
      this.checkDocumentLinks(
        c,
        doc.document_type,
        patch.case_participant_id,
        patch.case_evidence_id,
      );
      if (patch.case_participant_id !== undefined) {
        doc.case_participant_id = patch.case_participant_id;
      }
      if (patch.case_evidence_id !== undefined) doc.case_evidence_id = patch.case_evidence_id;
      if (patch.is_digital !== undefined) doc.is_digital = patch.is_digital;
      if (patch.display_name !== undefined) doc.display_name = patch.display_name?.trim() || null;
      await this.save(c);
    });
  }

  async deleteDocument(caseId: string, caseDocumentId: string): Promise<void> {
    return this.serial(async () => {
      const holds = (c: SandboxCase) =>
        c.documents.some((d) => d.case_document_id === caseDocumentId);
      const c = await this.owner(caseId, "document", holds);
      c.documents = c.documents.filter((d) => d.case_document_id !== caseDocumentId);
      for (const e of c.evidence) {
        if (e.case_document_id === caseDocumentId) e.case_document_id = null;
      }
      await this.save(c);
    });
  }

  async listDocuments(caseId: string): Promise<CaseDocumentRead[]> {
    const c = await this.forRead(caseId);
    // The file itself is not listed: `getDocumentFile` streams it.
    return c.documents.map((d) => ({
      caseDocumentId: d.case_document_id,
      documentType: d.document_type,
      caseParticipantId: d.case_participant_id,
      caseEvidenceId: d.case_evidence_id,
      // Uploaded before the sandbox kept them: a name the list can still show.
      fileName: d.file_name ?? "Document",
      fileSize: d.file_size ?? 0,
      isDigital: d.is_digital,
      displayName: d.display_name,
    }));
  }

  /**
   * As the backend seeds it for Kerala: the natively digital question is asked, and a paper
   * copy is confirmed by OTP only with `paperSigningConfirmation`.
   */
  async getFilingSettings(): Promise<FilingSettings> {
    return { nativelyDigital: true, paperSigningConfirmation: this.paperSigningConfirmation };
  }

  /** The form's own lists, in the backend's codes: the configuration the backend seeds. */
  async getDropDowns(): Promise<DropDownLists> {
    return builtInDropDowns(DROP_DOWN_NAMES);
  }

  /**
   * The sandbox has no bank registry of its own, so it asks the public IFSC directory the
   * backend's branches come from (razorpay/ifsc). A network failure throws, as the backend's
   * would; an unknown code is `null`.
   */
  async findBankBranch(ifsc: string, signal?: AbortSignal): Promise<BankBranch | null> {
    const code = ifsc.trim().toUpperCase();
    const res = await fetch(`https://ifsc.razorpay.com/${encodeURIComponent(code)}`, {
      headers: { accept: "application/json" },
      signal,
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`IFSC lookup failed (${res.status})`);
    const body: unknown = await res.json();
    const field = (key: string) => {
      const value = body && typeof body === "object" ? Reflect.get(body, key) : undefined;
      return typeof value === "string" ? value : "";
    };
    return {
      ifsc: code,
      bank: field("BANK"),
      branch: field("BRANCH"),
      address: field("ADDRESS") || null,
    };
  }

  /* A few pincodes for the demo; any other is unknown, and the filer types the two fields. */
  async findPinArea(pincode: string): Promise<PinArea | null> {
    return SANDBOX_PIN_AREAS[pincode.replace(/\D/g, "")] ?? null;
  }

  async listPoliceStations(pincode: string): Promise<string[]> {
    return policeStationsNear(pincode);
  }

  /* Every station the sandbox knows, as the backend lists every state it was seeded with. */
  async listAllPoliceStations(): Promise<string[]> {
    return policeStationsFor("punjab-haryana");
  }

  async getDocumentFile(caseId: string, caseDocumentId: string): Promise<Blob> {
    const c = await this.forRead(caseId);
    const doc = c.documents.find((d) => d.case_document_id === caseDocumentId);
    // Uploaded before the sandbox kept files: the backend would have it, the sandbox doesn't.
    if (!doc?.file) throw notFound("document");
    return doc.file;
  }

  async addParty(
    caseId: string,
    role: PartyRole,
    party: PartyInput | WitnessInput,
  ): Promise<AddedParty> {
    const account = await this.account().catch(() => null);
    return this.serial(async () => {
      const input: AnyInput = party;
      const c = await this.forSave(caseId);
      const roleName = ROLE[role];
      if (input.self && input.person) {
        throw refused(400, "A party added as yourself takes no other person.");
      }
      if (roleName === "COMPLAINANT" && input.institution) {
        const i = input.institution;
        if (!i.pan && !i.cin && !i.pan_cin_skip_declared) {
          throw refused(400, "A complainant institution needs a PAN or CIN.");
        }
      }
      let shared: Pick<ParticipantRead, "institution_id" | "institution"> | null = null;
      if (input.institution_id) {
        const sibling = c.participants.find(
          (p) => p.role === "ACCUSED" && p.institution_id === input.institution_id,
        );
        if (!sibling) throw refused(400, "No accused institution with that id on this case.");
        shared = { institution_id: sibling.institution_id, institution: sibling.institution };
      }
      if (roleName === "WITNESS" && input.person) {
        const name = input.person.name.trim().toLowerCase();
        const mobile = input.mobile_numbers?.[0] ?? null;
        const twice = c.participants.some(
          (p) =>
            p.role === "WITNESS" &&
            p.witness?.side === input.side &&
            (p.name_at_filing ?? "").trim().toLowerCase() === name &&
            (p.mobile_numbers[0] ?? null) === mobile,
        );
        if (twice) throw refused(400, "This person is already a witness for this side.", "E07033");
      }
      const ordinal = nextOrdinal(c.participants.filter((p) => p.role === roleName));
      const p = participantRead(input, roleName, ordinal, account, shared);
      c.participants.push(p);
      await this.save(c);
      return { participantId: p.case_participant_id, institutionId: p.institution_id };
    });
  }

  async updateParticipant(
    caseId: string,
    caseParticipantId: string,
    patch: ParticipantPatch,
  ): Promise<void> {
    return this.serial(async () => {
      const holds = (c: SandboxCase) =>
        c.participants.some((p) => p.case_participant_id === caseParticipantId);
      const c = await this.owner(caseId, "participant", holds);
      const p = c.participants.find((q) => q.case_participant_id === caseParticipantId);
      if (!p) throw notFound("participant");

      p.name_at_filing = patch.name_at_filing;
      p.gender_at_filing = patch.gender_at_filing ?? null;
      p.age_at_filing = patch.age_at_filing;
      if (patch.designation_at_filing !== undefined) {
        p.designation_at_filing = patch.designation_at_filing;
      }
      if (patch.disability_status !== undefined) p.disability_status = patch.disability_status;
      if (patch.mobile_numbers) p.mobile_numbers = [...patch.mobile_numbers];
      if (patch.email_addresses) p.email_addresses = [...patch.email_addresses];
      if (patch.addresses) p.addresses = patch.addresses.map(addressRead);

      // The company's details and contacts apply to everyone on the case for it.
      const company = p.institution_id
        ? c.participants.filter((q) => q.institution_id === p.institution_id)
        : [p];
      if (patch.institution) {
        const complainant = p.role === "COMPLAINANT";
        for (const q of company) {
          // The company's own contacts, and its declaration that they are unknown, stay;
          // `institution_contacts` changes them.
          const kept = q.institution?.contact_details_unknown_declared;
          q.institution = {
            ...institutionRead(patch.institution, {}, complainant),
            ...(kept === undefined ? {} : { contact_details_unknown_declared: kept }),
            mobile_numbers: q.institution?.mobile_numbers ?? [],
            email_addresses: q.institution?.email_addresses ?? [],
            addresses: q.institution?.addresses ?? [],
          };
        }
      }
      if (patch.institution_contacts) {
        for (const q of company) {
          if (!q.institution) continue;
          Object.assign(q.institution, listsRead(patch.institution_contacts));
          const declared = patch.institution_contacts.contact_details_unknown_declared;
          if (declared !== undefined && q.role !== "COMPLAINANT") {
            q.institution.contact_details_unknown_declared = declared;
          }
        }
      }

      if (patch.permanent_address !== undefined) {
        p.permanent_address = patch.permanent_address ? addressRead(patch.permanent_address) : null;
      }
      if (patch.is_party_in_person !== undefined) p.is_party_in_person = patch.is_party_in_person;
      if (patch.poa_given !== undefined) {
        if (patch.poa_given !== null && (p.role !== "COMPLAINANT" || p.institution_id)) {
          throw refused(400, "Only for an individual complainant.");
        }
        p.poa_given = patch.poa_given;
      }
      if (patch.resides_within_jurisdiction !== undefined) {
        p.resides_within_jurisdiction = patch.resides_within_jurisdiction;
      }
      if (patch.contact_details_unknown_declared !== undefined) {
        p.contact_details_unknown_declared = patch.contact_details_unknown_declared;
      }
      if (patch.party_in_person_affidavit !== undefined) {
        p.party_in_person_affidavit = patch.party_in_person_affidavit;
      }
      p.additional_details = structuredClone(patch.additional_details);
      if (p.witness) {
        if (patch.side) p.witness.side = patch.side;
        if (patch.what_will_witness_prove !== undefined) {
          p.witness.what_will_witness_prove = patch.what_will_witness_prove;
        }
        p.witness.additional_details = structuredClone(patch.additional_details);
      }
      p.updated_at = new Date().toISOString();
      await this.save(c);
    });
  }

  async removeParticipant(caseId: string, caseParticipantId: string): Promise<void> {
    return this.serial(async () => {
      const holds = (c: SandboxCase) =>
        c.participants.some((p) => p.case_participant_id === caseParticipantId);
      const c = await this.owner(caseId, "participant", holds);
      const gone = c.participants.find((p) => p.case_participant_id === caseParticipantId);
      if (!gone) throw notFound("participant");
      this.dropParticipant(c, gone);
      await this.save(c);
    });
  }

  /** Take a participant off, with their mandates and representations, as the backend does. */
  private dropParticipant(c: SandboxCase, gone: ParticipantRead) {
    const id = gone.case_participant_id;
    c.participants = c.participants.filter((p) => p.case_participant_id !== id);
    c.representations = c.representations.filter((r) => r.client_participant_id !== id);
    c.poaMandates = c.poaMandates.filter(
      (m) => m.represented_participant_id !== id && m.poa_participant_id !== id,
    );
    for (const d of c.documents) if (d.case_participant_id === id) d.case_participant_id = null;
    // A holder left with no mandate is no longer on the case.
    const holders = c.participants.filter(
      (p) =>
        p.role === "POA_HOLDER" &&
        !c.poaMandates.some((m) => m.poa_participant_id === p.case_participant_id),
    );
    for (const h of holders) this.dropParticipant(c, h);
    renumber(c, gone.role);
  }

  async searchAdvocates(query: string, signal?: AbortSignal): Promise<FoundAdvocate[]> {
    const q = query.trim().toLowerCase();
    if (q.length < ADVOCATE_SEARCH_MIN_LENGTH) return [];
    if (signal?.aborted) {
      throw new ApiError({ kind: "aborted", message: "The search was cancelled." });
    }
    return SANDBOX_ADVOCATES.filter(
      (a) => a.name.toLowerCase().includes(q) || a.barNumber.toLowerCase().includes(q),
    ).map((a) => ({ ...a }));
  }

  async addAdvocate(
    caseId: string,
    advocateId: string,
    clientParticipantIds: string[],
  ): Promise<string[]> {
    return this.serial(async () => {
      const c = await this.forSave(caseId);
      const advocate = SANDBOX_ADVOCATES.find((a) => a.id === advocateId);
      if (!advocate) throw refused(400, "That is not an approved advocate.");
      const clients = clientParticipantIds.map((id) =>
        c.participants.find((p) => p.case_participant_id === id && p.role === "COMPLAINANT"),
      );
      if (clients.length === 0 || clients.some((p) => !p)) {
        throw refused(400, "An advocate acts only for complainants on this case.");
      }
      const rows: RepresentationRead[] = clientParticipantIds.map((id) => ({
        representation_id: newId(),
        advocate_id: advocate.id,
        advocate_name: advocate.name,
        bar_registration_id: advocate.barNumber,
        client_participant_id: id,
      }));
      c.representations.push(...rows);
      await this.save(c);
      return rows.map((r) => r.representation_id);
    });
  }

  async endRepresentation(caseId: string, representationId: string): Promise<void> {
    return this.serial(async () => {
      const holds = (c: SandboxCase) =>
        c.representations.some((r) => r.representation_id === representationId);
      const c = await this.owner(caseId, "representation", holds);
      c.representations = c.representations.filter((r) => r.representation_id !== representationId);
      await this.save(c);
    });
  }

  async addPoaHolder(caseId: string, holder: PoaHolderInput): Promise<AddedPoaHolder> {
    const account = await this.account().catch(() => null);
    return this.serial(async () => {
      const c = await this.forSave(caseId);
      const forIds = holder.represented_participant_ids;
      const known = (id: string) =>
        c.participants.some((p) => p.case_participant_id === id && p.role === "COMPLAINANT");
      if (forIds.length === 0 || !forIds.every(known)) {
        throw refused(400, "A PoA holder acts only for complainants on this case.");
      }
      const ordinal = nextOrdinal(c.participants.filter((p) => p.role === "POA_HOLDER"));
      const p = participantRead(holder, "POA_HOLDER", ordinal, account, null);
      const mandates: PoaMandateRead[] = forIds.map((id) => ({
        poa_mandate_id: newId(),
        poa_participant_id: p.case_participant_id,
        represented_participant_id: id,
      }));
      c.participants.push(p);
      c.poaMandates.push(...mandates);
      await this.save(c);
      return {
        participantId: p.case_participant_id,
        mandateIds: mandates.map((m) => m.poa_mandate_id),
      };
    });
  }

  async revokePoaMandate(caseId: string, mandateId: string): Promise<void> {
    return this.serial(async () => {
      const holds = (c: SandboxCase) => c.poaMandates.some((m) => m.poa_mandate_id === mandateId);
      const c = await this.owner(caseId, "PoA mandate", holds);
      const mandate = c.poaMandates.find((m) => m.poa_mandate_id === mandateId);
      c.poaMandates = c.poaMandates.filter((m) => m.poa_mandate_id !== mandateId);
      const holderId = mandate?.poa_participant_id;
      const holder = c.participants.find((p) => p.case_participant_id === holderId);
      if (holder && !c.poaMandates.some((m) => m.poa_participant_id === holderId)) {
        this.dropParticipant(c, holder);
      }
      await this.save(c);
    });
  }

  private checkEvidenceDocument(c: SandboxCase, caseDocumentId: string | null | undefined) {
    if (caseDocumentId && !c.documents.some((d) => d.case_document_id === caseDocumentId)) {
      throw refused(400, "No document with that id on this case.");
    }
  }

  async addEvidence(caseId: string, input: NewEvidence): Promise<SavedEvidence> {
    return this.serial(async () => {
      const c = await this.forSave(caseId);
      this.checkEvidenceDocument(c, input.caseDocumentId);
      const row: EvidenceRead = {
        case_evidence_id: newId(),
        case_document_id: input.caseDocumentId ?? null,
        evidence_type: input.evidenceType,
        // Never reused while the row exists, so a removed row's number is not taken twice.
        ordinal: nextOrdinal(c.evidence.filter((e) => e.evidence_type === input.evidenceType)),
        evidence_info: structuredClone(input.evidenceInfo),
      };
      c.evidence.push(row);
      await this.save(c);
      return {
        caseEvidenceId: row.case_evidence_id,
        evidenceType: row.evidence_type,
        ordinal: row.ordinal,
      };
    });
  }

  async updateEvidence(
    caseId: string,
    caseEvidenceId: string,
    patch: { evidenceInfo?: EvidenceInfo; caseDocumentId?: string | null },
  ): Promise<SavedEvidence> {
    return this.serial(async () => {
      const c = await this.owner(caseId, "evidence", holdsEvidence(caseEvidenceId));
      const row = c.evidence.find((e) => e.case_evidence_id === caseEvidenceId);
      if (!row) throw notFound("evidence");
      this.checkEvidenceDocument(c, patch.caseDocumentId);
      if (patch.evidenceInfo !== undefined) row.evidence_info = structuredClone(patch.evidenceInfo);
      if (patch.caseDocumentId !== undefined) row.case_document_id = patch.caseDocumentId;
      await this.save(c);
      return { caseEvidenceId, evidenceType: row.evidence_type, ordinal: row.ordinal };
    });
  }

  async deleteEvidence(caseId: string, caseEvidenceId: string): Promise<void> {
    return this.serial(async () => {
      const c = await this.owner(caseId, "evidence", holdsEvidence(caseEvidenceId));
      c.evidence = c.evidence.filter((e) => e.case_evidence_id !== caseEvidenceId);
      for (const d of c.documents) {
        if (d.case_evidence_id === caseEvidenceId) d.case_evidence_id = null;
      }
      await this.save(c);
    });
  }

  async saveDetails(caseId: string, section: string, data: Record<string, unknown>): Promise<void> {
    return this.serial(async () => {
      const c = await this.forSave(caseId);
      c.details[section] = structuredClone(data);
      await this.save(c);
    });
  }

  async saveAffidavit(caseId: string, affidavit: string): Promise<void> {
    return this.serial(async () => {
      if (!hasVisibleText(affidavit)) throw refused(400, "The affidavit is empty.");
      const c = await this.forSave(caseId);
      c.affidavit = affidavit;
      await this.save(c);
    });
  }

  async validateCase(caseId: string): Promise<ValidationResult> {
    return this.serial(async () => {
      const errors = missingPieces(await this.forRead(caseId));
      return { isValid: errors.length === 0, errors };
    });
  }

  async getComplaintPdf(caseId: string): Promise<Blob> {
    return this.serial(async () => {
      /* A seeded sample draft (`sample-drafts.ts`) was never sent to a case, so it has no
         case id; it asks by its draft id and gets the sample PDF, as a case would. */
      if (caseId.startsWith(SAMPLE_DRAFT_PREFIX)) return fetchSampleComplaint();
      // As the backend does (devs, 2026-12-02): the PDF renders from the saved case
      // whether or not it is complete; only signing waits for a complete filing.
      await this.forRead(caseId);
      return fetchSampleComplaint();
    });
  }

  async submitForSigning(caseId: string): Promise<void> {
    return this.serial(async () => {
      const c = await this.forRead(caseId);
      if (c.status === "PENDING_SIGN") {
        throw refused(409, "The case is not a draft in progress.", "E07004");
      }
      if (missingPieces(c).length > 0) {
        throw refused(400, "The case is not complete yet.", "E07005");
      }
      c.status = "PENDING_SIGN";
      c.signingRound = (c.signingRound ?? 0) + 1;
      c.signing = null;
      c.signingOption = "DIGITAL";
      await this.save(c);
    });
  }

  async getSigningPackage(caseId: string): Promise<SigningPackage | null> {
    return this.serial(async () => {
      const c = await this.forRead(caseId);
      return c.status === "PENDING_SIGN" && c.signing ? structuredClone(c.signing) : null;
    });
  }

  async prepareSigningPackage(caseId: string): Promise<SigningPackage> {
    return this.serial(async () => {
      const c = await this.forRead(caseId);
      if (c.status !== "PENDING_SIGN") {
        throw refused(409, "The case is not pending signature.", "E07004");
      }
      if (!c.signing) {
        c.signing = signingPackageFor(c);
        if (c.signingOption === "PHYSICAL") onPaper(c.signing);
        await this.save(c);
      }
      return structuredClone(c.signing);
    });
  }

  async recordSignature(
    caseId: string,
    caseParticipantId: string,
    signedFileId: string,
  ): Promise<void> {
    return this.serial(async () => {
      const c = await this.forRead(caseId);
      const pkg = c.status === "PENDING_SIGN" ? c.signing : null;
      if (!pkg) throw refused(409, "The case is not pending signature.", "E07004");
      const signer = pkg.signatories.find((s) => s.caseParticipantId === caseParticipantId);
      if (!signer) throw refused(400, "That participant does not sign this filing.");
      if (signer.hasSigned) throw refused(409, "That participant has already signed.");
      if (!signedFileId.trim()) throw refused(400, "Name the signed document.");
      signer.hasSigned = true;
      // Each signature is made on top of the last: the next signer signs this copy.
      pkg.currentFileId = signedFileId;
      if (pkg.signatories.every((s) => s.hasSigned)) pkg.status = "COMPLETE";
      await this.save(c);
    });
  }

  async returnToDraft(caseId: string, reason: string): Promise<void> {
    return this.serial(async () => {
      const c = await this.forRead(caseId);
      if (c.status !== "PENDING_SIGN") {
        throw refused(409, "The case is not pending signature.", "E07004");
      }
      if (!reason.trim()) throw refused(400, "Say why the case goes back to draft.");
      c.status = "DRAFT_IN_PROGRESS";
      c.signing = null;
      c.signingOption = "DIGITAL";
      await this.save(c);
    });
  }

  /* The sandbox sends nothing: any 6 digits confirms, as demo sign-in does. It still
     refuses what the backend would: a case that is not frozen for signing. */
  async sendSigningOtp(caseId: string, signatoryId: string): Promise<void> {
    return this.serial(async () => {
      const c = await this.forRead(caseId);
      if (c.status !== "PENDING_SIGN") {
        throw refused(409, "The case is not pending signature.", "E07004");
      }
      if (!signatoryId.trim()) throw refused(400, "Name the signatory.");
    });
  }

  async verifySigningOtp(caseId: string, signatoryId: string, otp: string): Promise<boolean> {
    return this.serial(async () => {
      const c = await this.forRead(caseId);
      if (c.status !== "PENDING_SIGN") {
        throw refused(409, "The case is not pending signature.", "E07004");
      }
      if (!signatoryId.trim()) throw refused(400, "Name the signatory.");
      return /^\d{6}$/.test(otp);
    });
  }

  /* Signing on paper, as the backend's `physical_sign` does it. Nothing is texted: a
     signatory's link token is their participant id, and any 6 digits confirm. */

  async switchToPaperSigning(caseId: string): Promise<void> {
    return this.serial(async () => {
      const c = await this.forRead(caseId);
      if (c.status !== "PENDING_SIGN") {
        throw refused(409, "The case is not in a status this step can start from.", "E07004");
      }
      if (c.signingOption === "PHYSICAL") return;
      if (c.signing?.signatories.some((s) => s.hasSigned)) {
        throw refused(
          409,
          "Someone has already signed digitally; return the case to draft to switch.",
          "E07044",
        );
      }
      c.signingOption = "PHYSICAL";
      if (c.signing) onPaper(c.signing);
      await this.save(c);
    });
  }

  async uploadPaperSignedCopy(
    caseId: string,
    file: Blob,
    fileName: string,
    reason: PaperFallbackReason,
    note?: string,
  ): Promise<SigningPackage> {
    return this.serial(async () => {
      const c = await this.forRead(caseId);
      const pkg = this.paperPackage(c);
      if (file.type !== "application/pdf" && !/\.pdf$/i.test(fileName)) {
        throw refused(400, "Upload the signed complaint as a PDF.", "E00400");
      }
      if (reason === "other" && !note?.trim()) throw refused(400, "Say why.", "E00400");
      pkg.currentFileId = newId();
      pkg.paperUpload = { uploadedAt: new Date().toISOString() };
      if (this.paperSigningConfirmation) {
        // A new copy: every confirmation starts over, on it.
        pkg.status = "OPEN";
        for (const s of pkg.signatories) {
          s.confirmed = false;
          s.hasSigned = false;
        }
      } else {
        // No confirmation asked: the copy signs everyone, as the backend does.
        pkg.status = "COMPLETE";
        for (const s of pkg.signatories) {
          s.confirmed = true;
          s.hasSigned = true;
        }
      }
      await this.save(c);
      return structuredClone(pkg);
    });
  }

  async resendPaperConfirmation(caseId: string, caseParticipantId: string): Promise<void> {
    return this.serial(async () => {
      this.paperSignatory(await this.forRead(caseId), caseParticipantId);
    });
  }

  async confirmPaperSignature(caseId: string, token: string, otp: string): Promise<void> {
    return this.serial(async () => {
      const c = await this.forRead(caseId);
      const signer = this.paperSignatory(c, token);
      if (!/^\d{6}$/.test(otp)) throw refused(400, "The code is wrong or has expired.", "E07046");
      signer.confirmed = true;
      const pkg = this.paperPackage(c);
      // The last confirmation signs everyone, as the backend does.
      if (pkg.signatories.every((s) => s.confirmed)) {
        for (const s of pkg.signatories) s.hasSigned = true;
        pkg.status = "COMPLETE";
      }
      await this.save(c);
    });
  }

  /** The open package of a case signed on paper, or the backend's refusal. */
  private paperPackage(c: SandboxCase): SigningPackage {
    if (c.status !== "PENDING_SIGN" || !c.signing) {
      throw refused(409, "The case is not in a status this step can start from.", "E07004");
    }
    if (c.signingOption !== "PHYSICAL") {
      throw refused(409, "This step does not apply to how this case is being signed.", "E07044");
    }
    return c.signing;
  }

  /** A signatory who can still confirm the uploaded copy, or the backend's refusal. */
  private paperSignatory(c: SandboxCase, caseParticipantId: string): PackageSignatory {
    const pkg = this.paperPackage(c);
    if (!pkg.paperUpload) {
      throw refused(409, "Upload the physically signed copy first.", "E07045");
    }
    const signer = pkg.signatories.find((s) => s.caseParticipantId === caseParticipantId);
    if (!signer) throw refused(400, "The code is wrong or has expired.", "E07046");
    if (signer.confirmed) throw refused(409, "This signatory has already confirmed.", "E07047");
    return signer;
  }

  async getCase(caseId: string): Promise<CaseRead> {
    return this.serial(async () => {
      const c = await this.forRead(caseId);
      return structuredClone({
        participants: c.participants,
        representations: c.representations,
        poa_mandates: c.poaMandates,
        evidence: c.evidence,
        details: c.details,
        affidavit: c.affidavit,
        status: c.status ?? "DRAFT_IN_PROGRESS",
      });
    });
  }
}

/**
 * What `validateCase` reports missing: a shorter check than the backend's (who is on the
 * case, the three evidence rows, both details sections and the affidavit).
 */
function missingPieces(c: SandboxCase): ValidationError[] {
  const errors: ValidationError[] = [];
  const of = (role: ParticipantRole) => c.participants.filter((p) => p.role === role);
  if (of("COMPLAINANT").length === 0) {
    errors.push({
      field: "participants.complainants",
      message: "Add at least one complainant.",
    });
  }
  for (const p of of("COMPLAINANT")) {
    const represented = c.representations.some(
      (r) => r.client_participant_id === p.case_participant_id,
    );
    if (!represented && !p.is_party_in_person) {
      errors.push({
        field: `participants.${p.case_participant_id}`,
        message: `Complainant #${p.ordinal} has no advocate and is not appearing in person.`,
      });
    }
  }
  if (of("ACCUSED").length === 0) {
    errors.push({ field: "participants.accused", message: "Add at least one accused." });
  }
  for (const need of REQUIRED_EVIDENCE) {
    if (!c.evidence.some((e) => e.evidence_type === need.type)) {
      errors.push({ field: need.field, message: need.message });
    }
  }
  for (const need of REQUIRED_DETAILS) {
    if (!c.details[need.section]) {
      errors.push({ field: `details.${need.section}`, message: need.message });
    }
  }
  if (!c.affidavit) errors.push({ field: "affidavit", message: "Add the affidavit." });
  return errors;
}

/** Mark a package as signed on paper: nobody has confirmed a copy, as none is uploaded. */
function onPaper(pkg: SigningPackage): void {
  pkg.signingOption = "PHYSICAL";
  pkg.paperUpload = null;
  for (const s of pkg.signatories) s.confirmed = false;
}

/** Where the sandbox puts the signature block: two boxes a row, on the affidavit's page. */
const SANDBOX_AFFIDAVIT_PAGE = 3;
const BOX = { width: 240, height: 60, left: 48, right: 307, top: 520, gap: 80 };

/**
 * The signing package for a frozen case, as the backend's phase 1 builds it: each
 * complainant, followed by any PoA holder acting for them, with a box each on the
 * affidavit page. The files are made-up ids: no PDF is stored here.
 */
function signingPackageFor(c: SandboxCase): SigningPackage {
  const complainants = c.participants
    .filter((p) => p.role === "COMPLAINANT")
    .sort((a, b) => a.ordinal - b.ordinal);
  const labelOf = new Map(
    complainants.map((p, i) => [p.case_participant_id, `Complainant ${i + 1}`]),
  );
  // As the backend orders them: every complainant, then every PoA holder.
  const signatories: PackageSignatory[] = [
    ...complainants.map((p) => ({
      caseParticipantId: p.case_participant_id,
      name: p.name_at_filing ?? p.institution?.entity_name ?? "-",
      label: labelOf.get(p.case_participant_id) ?? "",
      hasSigned: false,
    })),
    ...c.participants
      .filter((h) => h.role === "POA_HOLDER")
      .map((h) => ({
        caseParticipantId: h.case_participant_id,
        name: h.name_at_filing ?? "-",
        label: `PoA holder for ${c.poaMandates
          .filter((m) => m.poa_participant_id === h.case_participant_id)
          .flatMap((m) => labelOf.get(m.represented_participant_id) ?? [])
          .join(", ")}`,
        hasSigned: false,
      })),
  ];
  const placeholders: PackagePlaceholder[] = signatories.map((s, i) => ({
    caseParticipantId: s.caseParticipantId,
    page: SANDBOX_AFFIDAVIT_PAGE,
    x: i % 2 === 0 ? BOX.left : BOX.right,
    y: BOX.top - Math.floor(i / 2) * BOX.gap,
    width: BOX.width,
    height: BOX.height,
    signerName: s.name,
    reason: s.label,
  }));
  const fileId = newId();
  return {
    caseId: c.caseId,
    signingRound: c.signingRound ?? 1,
    status: "OPEN",
    complaintFileId: fileId,
    signingFileId: fileId,
    currentFileId: fileId,
    pageCount: SANDBOX_AFFIDAVIT_PAGE,
    affidavitPage: SANDBOX_AFFIDAVIT_PAGE,
    signatories,
    placeholders,
  };
}

/** A store in memory: for tests, and anywhere IndexedDB is not available. */
export function memoryCaseStore(): CaseStore {
  const cases = new Map<string, SandboxCase>();
  return {
    async get(caseId) {
      const c = cases.get(caseId);
      return c ? structuredClone(c) : undefined;
    },
    async put(record) {
      cases.set(record.caseId, structuredClone(record));
    },
    async list() {
      return [...cases.values()].map((c) => structuredClone(c));
    },
  };
}

/* ─────────────────────────── The backend case, in IndexedDB ──────────────────────── */

/**
 * Where `SandboxCaseFiling` keeps each backend case. A database of its own, so
 * adding it left the drafts database at its version: another branch that still opens
 * `dristi-efiling` at version 1 keeps working.
 */
const CASES_DB_NAME = "dristi-efiling-cases";
const CASES_DB_VERSION = 1;

interface CasesDB extends DBSchema {
  cases: {
    key: string;
    value: SandboxCase;
  };
}

let casesDbPromise: Promise<IDBPDatabase<CasesDB>> | null = null;

function openCases(): Promise<IDBPDatabase<CasesDB>> {
  return openDB<CasesDB>(CASES_DB_NAME, CASES_DB_VERSION, {
    upgrade(database) {
      if (!database.objectStoreNames.contains("cases")) {
        database.createObjectStore("cases", { keyPath: "caseId" });
      }
    },
    // Another tab is opening a newer version: let go, so it isn't left waiting.
    blocking() {
      void casesDbPromise?.then((database) => database.close()).catch(() => undefined);
      casesDbPromise = null;
    },
    terminated() {
      casesDbPromise = null;
    },
  });
}

async function openCasesOrReset(): Promise<IDBPDatabase<CasesDB>> {
  try {
    return await openCases();
  } catch (error) {
    // This browser has a newer version, left by another branch. It holds only sandbox
    // cases, so start it over instead of failing every call.
    if (!(error instanceof DOMException && error.name === "VersionError")) throw error;
    await deleteDB(CASES_DB_NAME);
    return openCases();
  }
}

function casesDb(): Promise<IDBPDatabase<CasesDB>> {
  casesDbPromise ??= openCasesOrReset().catch((error: unknown) => {
    casesDbPromise = null; // let the next call try again
    throw error;
  });
  return casesDbPromise;
}

const indexedDbCaseStore: CaseStore = {
  async get(caseId) {
    return (await casesDb()).get("cases", caseId);
  },
  async put(record) {
    await (await casesDb()).put("cases", record);
  },
  async list() {
    return (await casesDb()).getAll("cases");
  },
};

/** The signed-in person, for a party added as `self`; unknown when the session is not. */
async function currentAccount(): Promise<SandboxAccount> {
  const account = await getAuthService().getCurrentAccount();
  return { name: account.name ?? "", mobile: account.mobile };
}

/** The sandbox's stand-in for the pincode locations the backend is seeded with. */
const SANDBOX_PIN_AREAS: Readonly<Record<string, PinArea>> = {
  "134109": { district: "Panchkula", state: "Haryana" },
  "160017": { district: "Chandigarh", state: "Chandigarh" },
  "380001": { district: "Ahmedabad", state: "Gujarat" },
  "682001": { district: "Ernakulam", state: "Kerala" },
  "682031": { district: "Ernakulam", state: "Kerala" },
};

/** The backend case, answered in this browser. Cases survive a reload, like their drafts. */
export class IndexedDbCaseFilingRepository extends SandboxCaseFiling {
  constructor() {
    super(indexedDbCaseStore, currentAccount);
  }
}
