/**
 * Documents — the case register of individual files. This is not the
 * compiled Case file, an application packet, a hearing, or an order.
 * Bail bonds are a sibling population of that register, not a type
 * filter.
 *
 * Featured dummy content comes from `documents-dummy.json`. Labels follow
 * Laws sentence case; statutory short forms (BNSS, PW-1, NI Act) stay as
 * written.
 */
import pack from "./documents-dummy.json";
import { counselFor, type CaseRecord, type Parties } from "./types";
import type { ApplicationRecord } from "./application-record";
import { isSubmittedToCourt } from "./applications";
import type { SavedDocumentSubmission } from "./saved-document-submissions";

/**
 * Mutually exclusive populations on the documents register. The court's own
 * papers (plea record, questionnaire) are on the record for the case file,
 * but the Document Submission PRD gives them no source or type, so the
 * Documents tab lists neither.
 */
export type DocumentKind = "documents" | "bail-bonds" | "court-records";

/**
 * The Documents tab's types (DSB-11): the three a filer picks in Submit
 * documents, then one per other source. Bail bonds and court records are
 * their own populations, never a filter value.
 */
export type DocumentTypeId =
  | "affidavit"
  | "memo"
  | "evidence"
  | "deposition"
  | "filing"
  | "vakalatnama"
  | "application"
  | "bail-bond"
  | "bail-bond-attachment"
  | "payment-receipt"
  | "court-record";

/**
 * The flow a document came in through, shown under its title (view-case
 * §10.1, DOC-11). Recording statements is the PRD's name for depositions,
 * whose flow is still to be built; Vakalatnama generation is left out until
 * that feature exists.
 */
export type DocumentSourceId =
  | "filing"
  | "application"
  | "bail-bond"
  | "submission"
  | "join-case"
  | "payment"
  | "recording-statements";

/**
 * Held for every document, never shown as a column (DSB-05). A draft or one
 * waiting for its signature is only under Needs attention (DSB-09); Marked as
 * evidence is read off `evidenceNumber`. Pending review is the bail bond's
 * own step (with the magistrate), outside this PRD.
 */
export type DocumentStatus = "draft" | "pending-signature" | "submitted" | "pending-review";

export const DOCUMENT_KINDS: { id: DocumentKind; label: string }[] = [
  { id: "documents", label: "Documents" },
  { id: "bail-bonds", label: "Bail bonds" },
];

export const DOCUMENT_TYPES: {
  id: DocumentTypeId;
  label: string;
  kind: DocumentKind;
}[] = [
  { id: "affidavit", label: "Affidavit", kind: "documents" },
  { id: "memo", label: "Memo", kind: "documents" },
  { id: "evidence", label: "Evidence", kind: "documents" },
  { id: "deposition", label: "Deposition", kind: "documents" },
  { id: "filing", label: "Filing", kind: "documents" },
  /* A vakalatnama is "Vakalatnama", however it came in (DOC-12). */
  { id: "vakalatnama", label: "Vakalatnama", kind: "documents" },
  { id: "application", label: "Application", kind: "documents" },
  { id: "bail-bond", label: "Bail bond", kind: "bail-bonds" },
  /* A paper filed with a bail bond is a document, typed by its own title
     (DOC-12), listed with the other documents under source Bail bond. */
  { id: "bail-bond-attachment", label: "Bail bond attachment", kind: "documents" },
  /* Nobody submits a receipt: the payment makes it (§10.1, DOC-13). */
  { id: "payment-receipt", label: "Payment receipt", kind: "documents" },
  { id: "court-record", label: "Court record", kind: "court-records" },
];

/** In §10.1's order: the Source filter lists them so. */
export const DOCUMENT_SOURCES: { id: DocumentSourceId; label: string }[] = [
  { id: "filing", label: "Filing" },
  { id: "application", label: "Application" },
  { id: "bail-bond", label: "Bail bond" },
  { id: "submission", label: "Submitted directly" },
  { id: "join-case", label: "Join a case" },
  { id: "payment", label: "Payment" },
  { id: "recording-statements", label: "Recording statements" },
];

export const DOCUMENT_STATUSES: { id: DocumentStatus; label: string }[] = [
  { id: "draft", label: "Draft" },
  { id: "pending-signature", label: "Pending signature" },
  { id: "submitted", label: "Submitted" },
  { id: "pending-review", label: "Pending review" },
];

export function documentTypeLabel(id: DocumentTypeId): string {
  return DOCUMENT_TYPES.find((item) => item.id === id)?.label ?? id;
}

/**
 * What a document is, as its Type shows it (view-case DOC-12). Vakalatnamas,
 * bail bonds, payment receipts and recorded statements have a fixed type
 * however they came in. A document filed with the complaint or attached to an
 * application or a bail bond is typed
 * by the upload slot or field it went into, which is also its title there
 * (case-file §3.1, rows 3 and 6), so the title stands for it. One submitted
 * directly keeps the type its filer chose.
 */
export function documentTypeShown(
  document: Pick<CaseDocument, "type" | "source" | "title">,
): string {
  if (document.type === "deposition") return "Recorded statement";
  if (
    document.type === "vakalatnama" ||
    document.type === "bail-bond" ||
    document.type === "payment-receipt"
  ) {
    return documentTypeLabel(document.type);
  }
  if (
    document.source === "filing" ||
    document.source === "application" ||
    document.source === "bail-bond"
  ) {
    return document.title;
  }
  return documentTypeLabel(document.type);
}

export function documentKind(type: DocumentTypeId): DocumentKind {
  return DOCUMENT_TYPES.find((item) => item.id === type)?.kind ?? "documents";
}

export function isDocumentKind(value: string): value is DocumentKind {
  return DOCUMENT_KINDS.some((item) => item.id === value);
}

export function documentKindTitle(kind: DocumentKind): string {
  return DOCUMENT_KINDS.find((item) => item.id === kind)?.label ?? kind;
}

export function isDocumentTypeId(value: string): value is DocumentTypeId {
  return DOCUMENT_TYPES.some((item) => item.id === value);
}

export function documentSourceLabel(id: DocumentSourceId): string {
  return DOCUMENT_SOURCES.find((item) => item.id === id)?.label ?? id;
}

export function documentStatusLabel(status: DocumentStatus): string {
  return DOCUMENT_STATUSES.find((item) => item.id === status)?.label ?? status;
}

export type DocumentPerson = {
  id: string;
  name: string;
  role: string;
  filterLabel: string;
};

export type LinkedRecord = {
  id: string;
  label: string;
};

export type CaseDocument = {
  id: string;
  /** The identifier the system gave the document when it was stored. */
  filingId: string;
  title: string;
  type: DocumentTypeId;
  submissionStatus: DocumentStatus;
  submittedOn: string;
  submittedById: string;
  source: DocumentSourceId;
  linkedApplication: LinkedRecord | null;
  linkedHearing: LinkedRecord | null;
  /**
   * The Document number: the stored identifier, shown once the document is
   * on the record (DOC-15). Null until then. Stays after marking.
   */
  provisionalId: string | null;
  /** P1, P2… or D1, D2…, given at marking (DSB-14). Null until marked. */
  evidenceNumber: string | null;
  href?: string;
  /** Every file of a document filed with several (Submit documents); `href`
   *  is the first. */
  files?: { label: string; src: string }[];
  page?: number;
};

export type DocumentsFile = {
  caseNumber: string;
  parties: Parties;
  court: string;
  people: DocumentPerson[];
  documents: CaseDocument[];
};

export function personIdentity(person: DocumentPerson): string {
  const [left] = person.filterLabel.split(" — ");
  return left?.trim() || person.name;
}

export function submittedByName(
  document: CaseDocument,
  peopleById: Map<string, DocumentPerson>,
): string {
  const person = peopleById.get(document.submittedById);
  return person ? personIdentity(person) : document.submittedById;
}

export function submittedByRole(
  document: CaseDocument,
  peopleById: Map<string, DocumentPerson>,
): string {
  return peopleById.get(document.submittedById)?.role ?? "";
}

export function documentSrc(document: CaseDocument): string | undefined {
  if (!document.href) return undefined;
  return document.page ? `${document.href}#page=${document.page}` : document.href;
}

function typeFromPack(label: string): DocumentTypeId {
  const normalized = label.trim().toLowerCase();
  const match = DOCUMENT_TYPES.find((item) => item.label.toLowerCase() === normalized);
  if (!match) {
    throw new Error(`Unknown document type in dummy pack: ${label}`);
  }
  return match.id;
}

function sourceFromPack(label: string): DocumentSourceId {
  const normalized = label.trim().toLowerCase();
  const match = DOCUMENT_SOURCES.find((item) => item.label.toLowerCase() === normalized);
  if (!match) {
    throw new Error(`Unknown document source in dummy pack: ${label}`);
  }
  return match.id;
}

function submissionStatusFromPack(value: string): DocumentStatus {
  const normalized = value.trim().toLowerCase();
  const match = DOCUMENT_STATUSES.find((item) => item.label.toLowerCase() === normalized);
  if (!match) {
    throw new Error(`Unknown document status in dummy pack: ${value}`);
  }
  return match.id;
}

function linkedFromPack(value: { id: string; label: string } | undefined): LinkedRecord | null {
  if (!value) return null;
  return { id: value.id, label: value.label };
}

function featuredPeople(): DocumentPerson[] {
  return pack.people.map((item) => {
    const [left, role] = item.label.split(" — ");
    const name = left.split(",")[0]?.trim() ?? left;
    return {
      id: item.id,
      name,
      role: role ?? "",
      filterLabel: item.label,
    };
  });
}

/**
 * A pack row, whether it comes from the featured case's register or from an
 * `extraCases` entry. Spelled out rather than inferred off the JSON because
 * the two sources carry different optional fields and both must parse
 * through the same throwing validators.
 */
type PackDocumentRow = {
  filingId: string;
  title: string;
  type: string;
  submissionStatus: string;
  submittedOn: string;
  submittedById: string;
  source: string;
  evidenceNumber: string | null;
  linkedApplication?: { id: string; label: string } | null;
  linkedHearing?: { id: string; label: string } | null;
  href?: string;
  page?: number;
};

/**
 * A vakalatnama's name in the case file, which this register uses too
 * (view-case DOC-10, case-file §3.1): "Vakalatnama - [litigant name]". The
 * demo pack has no litigant on the row, so it is read from the side of the
 * advocate who filed it.
 */
function vakalatnamaTitle(row: PackDocumentRow, parties: CaseRecord["parties"]): string {
  const accused = /^ADV-A-|-counsel-a-/.test(row.submittedById);
  return `Vakalatnama - ${accused ? parties.accused : parties.complainant}`;
}

function documentFromPack(row: PackDocumentRow, parties: CaseRecord["parties"]): CaseDocument {
  const type = typeFromPack(row.type);
  return {
    id: row.filingId,
    filingId: row.filingId,
    title:
      type === "vakalatnama"
        ? vakalatnamaTitle(row, parties)
        : row.title.trim() || documentTypeLabel(type),
    type,
    submissionStatus: submissionStatusFromPack(row.submissionStatus),
    submittedOn: row.submittedOn,
    submittedById: row.submittedById,
    source: sourceFromPack(row.source),
    linkedApplication: linkedFromPack(row.linkedApplication ?? undefined),
    linkedHearing: linkedFromPack(row.linkedHearing ?? undefined),
    provisionalId: null,
    evidenceNumber: row.evidenceNumber,
    // Defensive: href and page are optional on a pack row — a file-less
    // register entry stays representable.
    href: row.href,
    page: row.page,
  };
}

function featuredFile(record: CaseRecord): DocumentsFile {
  return {
    caseNumber: record.caseNumber,
    parties: record.parties,
    court: pack.case.court,
    people: featuredPeople(),
    documents: (pack.documents as PackDocumentRow[]).map((row) =>
      documentFromPack(row, record.parties),
    ),
  };
}

/**
 * Registers for the non-featured cases, keyed by fixture id. Their rows name
 * people by the generated ids `peopleFrom` produces (`<case>-complainant`,
 * `<case>-counsel-c-0`, …), so populating a case here needs no people
 * authoring — the fixture's own cause title and counsel stay the one source.
 */
const EXTRA_PACKS = pack.extraCases as Record<string, PackDocumentRow[] | undefined>;

function peopleFrom(record: CaseRecord): DocumentPerson[] {
  const people: DocumentPerson[] = [
    {
      id: `${record.id}-complainant`,
      name: record.parties.complainant,
      role: "Complainant",
      filterLabel: `${record.parties.complainant} — Complainant`,
    },
    {
      id: `${record.id}-accused`,
      name: record.parties.accused,
      role: "Accused",
      filterLabel: `${record.parties.accused} — Accused`,
    },
  ];

  counselFor(record, "complainant").forEach((name, index) => {
    people.push({
      id: `${record.id}-counsel-c-${index}`,
      name,
      role: "Complainant counsel",
      filterLabel: `${name} — Complainant counsel`,
    });
  });
  counselFor(record, "accused").forEach((name, index) => {
    people.push({
      id: `${record.id}-counsel-a-${index}`,
      name,
      role: "Accused counsel",
      filterLabel: `${name} — Accused counsel`,
    });
  });

  return people;
}

const FEATURED_CASE_ID = "c-1001";

export function documentsFile(record: CaseRecord): DocumentsFile {
  if (record.id === FEATURED_CASE_ID) return featuredFile(record);
  return {
    caseNumber: record.caseNumber,
    parties: record.parties,
    court: record.court,
    people: peopleFrom(record),
    documents: (EXTRA_PACKS[record.id] ?? []).map((row) => documentFromPack(row, record.parties)),
  };
}

export const DOCUMENTS_PAGE_SIZES = [10, 20, 30, 40, 50] as const;
export type DocumentsPageSize = (typeof DOCUMENTS_PAGE_SIZES)[number];
export const DOCUMENTS_PAGE_SIZE: DocumentsPageSize = 10;

export function isDocumentsPageSize(value: number): value is DocumentsPageSize {
  return (DOCUMENTS_PAGE_SIZES as readonly number[]).includes(value);
}

export type DocumentsSelection = {
  rows: CaseDocument[];
  total: number;
  page: number;
  pageCount: number;
  from: number;
  to: number;
  documentsCount: number;
  bailBondsCount: number;
};

export function selectDocuments(options: {
  documents: CaseDocument[];
  kind: DocumentKind;
  typeId: DocumentTypeId | null;
  submittedById: string | null;
  /** Case-insensitive fragment of the title, document number or evidence number;
   *  empty/whitespace means no search. */
  filingQuery?: string;
  /** A pager size, or any count when the list grows by "Show more". */
  pageSize: number;
  page: number;
}): DocumentsSelection {
  const query = options.filingQuery?.trim().toLowerCase() ?? "";
  const shared = options.documents.filter((document) => {
    if (options.submittedById && document.submittedById !== options.submittedById) {
      return false;
    }
    // The search spans both registers, like the submitter filter, so the
    // group-tab counts answer "where did my match land".
    if (
      query &&
      ![document.title, document.provisionalId, document.evidenceNumber].some((value) =>
        value?.toLowerCase().includes(query),
      )
    ) {
      return false;
    }
    return true;
  });

  const documentsCount = shared.filter((item) => documentKind(item.type) === "documents").length;
  const bailBondsCount = shared.filter((item) => documentKind(item.type) === "bail-bonds").length;

  const matched = shared.filter((document) => {
    if (documentKind(document.type) !== options.kind) return false;
    if (options.typeId && document.type !== options.typeId) return false;
    return true;
  });

  const sorted = [...matched].sort((a, b) => {
    const byDate = b.submittedOn.localeCompare(a.submittedOn);
    return byDate !== 0 ? byDate : b.id.localeCompare(a.id);
  });

  const pageSize = options.pageSize;
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const page = Math.min(options.page, pageCount);
  const start = (page - 1) * pageSize;
  const rows = sorted.slice(start, start + pageSize);

  return {
    rows,
    total: sorted.length,
    page,
    pageCount,
    from: sorted.length === 0 ? 0 : start + 1,
    to: start + rows.length,
    documentsCount,
    bailBondsCount,
  };
}

export function documentPageWindow(page: number, pageCount: number): (number | "gap")[] {
  if (pageCount <= 7) {
    return Array.from({ length: pageCount }, (_, index) => index + 1);
  }
  const pages = new Set([1, pageCount, page, page - 1, page + 1]);
  const visible = [...pages]
    .filter((entry) => entry >= 1 && entry <= pageCount)
    .sort((a, b) => a - b);

  return visible.flatMap((entry, index) =>
    index > 0 && entry - visible[index - 1] > 1 ? ["gap" as const, entry] : [entry],
  );
}

/**
 * A document filed through Submit documents, as a row of this register: one
 * row per document, whatever its submission carried (DSB-02). The row keeps
 * the filing's id, so the register can open the filing itself, steps and all.
 */
export function documentFromFiling(item: ApplicationRecord): CaseDocument {
  const files = item.documents.flatMap((doc) =>
    doc.src ? [{ label: doc.label, src: doc.src }] : [],
  );
  const file = files[0];
  return {
    id: item.id,
    /* The number allotted on submission, as its application shows it. */
    filingId: item.temporaryId ?? item.id,
    title: item.name,
    type: FILING_TYPE[item.source.type] ?? "evidence",
    submissionStatus: documentStatusFromFiling(item.status),
    // Not yet filed: the day it was started, so it sorts among its peers.
    submittedOn: item.submittedOn ?? item.createdOn,
    submittedById: item.filedById,
    source: "submission",
    linkedApplication: null,
    linkedHearing: null,
    provisionalId: null,
    evidenceNumber: null,
    href: file?.src,
    files,
  };
}

/**
 * A submitted application's attachments on this register (DSB-11, DSB-22,
 * DSB-23), each named by its field or by the filer. Only the attachments: the
 * application itself is read on the Applications tab, which already shows
 * its papers (PM, Oct 26). Only once it is submitted: a draft, or one still
 * to be signed or paid, is not on the record. Who may see it follows the
 * Applications tab, which has already filtered the rows it gets.
 */
export function documentsFromApplication(item: ApplicationRecord): CaseDocument[] {
  if (!isSubmittedToCourt(item.status)) return [];
  const submittedOn = item.submittedOn ?? item.createdOn;
  const row = (
    id: string,
    filingId: string,
    title: string,
    files: { label: string; src: string }[],
  ): CaseDocument => ({
    id,
    filingId,
    title,
    type: "application",
    submissionStatus: "submitted",
    submittedOn,
    submittedById: item.filedById,
    source: "application",
    linkedApplication: null,
    linkedHearing: null,
    provisionalId: null,
    evidenceNumber: null,
    href: files[0]?.src,
    files,
  });
  return (item.source.attachments ?? []).map((attachment, index) =>
    row(
      `${item.id}:attachment-${index}`,
      /* Demo stand-in: the application's number and the attachment's place
         in it, until the backend stores attachments with their own id. */
      `${item.temporaryId ?? item.id}-${index + 1}`,
      attachment.label,
      attachment.files.flatMap((file) =>
        file.href ? [{ label: file.label, src: file.href }] : [],
      ),
    ),
  );
}

/** Who stands for the court in this register's Submitted by. */
export const COURT_PERSON_ID = "court";

/**
 * What a member of the court submitted from the court's case page (DSB-04),
 * as rows of this register: signed by them as they submitted it (DSB-18), so
 * on the record at once. Submitted by reads "Court", with the seat beneath.
 */
export function documentsFromCourt(saved: SavedDocumentSubmission[]): {
  documents: CaseDocument[];
  people: DocumentPerson[];
} {
  const mine = saved.filter((item) => item.byCourt && item.status === "submitted");
  const seat = mine[0]?.byCourt;
  return {
    documents: mine.flatMap((item) =>
      item.documents.map((doc) => {
        const files = doc.files.map((file) => ({ label: file.label, src: file.href }));
        return {
          id: doc.id,
          filingId: doc.id,
          title: doc.title,
          type: FILING_TYPE[doc.type] ?? "evidence",
          submissionStatus: "submitted" as const,
          submittedOn: item.submittedOn ?? item.addedOn.slice(0, 10),
          submittedById: COURT_PERSON_ID,
          source: "submission" as const,
          linkedApplication: null,
          linkedHearing: null,
          provisionalId: null,
          evidenceNumber: null,
          href: files[0]?.src,
          files,
        };
      }),
    ),
    people: seat
      ? [
          {
            id: COURT_PERSON_ID,
            name: seat.name,
            role: `${seat.role}, ${seat.court}`,
            filterLabel: "Court",
          },
        ]
      : [],
  };
}

const FILING_TYPE: Record<string, DocumentTypeId> = {
  affidavits: "affidavit",
  memos: "memo",
  evidence: "evidence",
};

/** Who filed them, in this register's people shape. */
export function documentPeopleFromFilings(items: ApplicationRecord[]): DocumentPerson[] {
  const seen = new Map<string, DocumentPerson>();
  for (const item of items) {
    if (seen.has(item.filedById)) continue;
    const side =
      item.side === "court" ? "Court" : item.side === "accused" ? "Accused" : "Complainant";
    seen.set(item.filedById, {
      id: item.filedById,
      name: item.filedBy,
      role: `${side} advocate`,
      filterLabel: item.filedBy,
    });
  }
  return [...seen.values()];
}

/** No payment for a document (DSB-19): it is a draft, waits for its
 *  signature, or is on the record. */
function documentStatusFromFiling(status: ApplicationRecord["status"]): DocumentStatus {
  return status === "draft" || status === "pending-signature" ? status : "submitted";
}

/** Still the filer's to finish: nothing has gone to the court yet. */
export function documentNotSubmitted(document: CaseDocument): boolean {
  return document.submissionStatus === "draft" || document.submissionStatus === "pending-signature";
}

/**
 * Give every document on the record its Document number: the identifier the
 * system already gave it when it was stored, with no numbering of its own
 * (DOC-15). Drafts and documents waiting for a signature are not on the
 * record yet and get none. Bail bonds are the tab's sibling population, so
 * only the Documents list is numbered.
 */
export function withProvisionalIds(documents: CaseDocument[]): CaseDocument[] {
  return documents.map((document) => ({
    ...document,
    provisionalId:
      !documentNotSubmitted(document) && documentKind(document.type) === "documents"
        ? document.filingId
        : null,
  }));
}

/** The Exhibit number column: the exhibit number once the document is marked as
 *  evidence, nothing until then (view-case DOC-18). The Document number (DOC-15)
 *  never stands in for it. */
export function evidenceNumberShown(document: CaseDocument): string | null {
  return document.evidenceNumber;
}
