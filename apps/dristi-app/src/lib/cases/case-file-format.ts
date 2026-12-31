/**
 * The case file in the format set by case-file.md (dristi-be PRDs, v42):
 * sections in the order the state's format gives (§6.2), documents named as
 * §3.1 gives, and Exhibits built from the evidence numbers actually given on
 * the case (CFL-09, CFL-31).
 *
 * The documents are the fictional PDF pack under /case-file/; names, dates
 * and receipt numbers are taken from those PDFs. Leaf ids are the older
 * tree's ids, so the digital read and the Documents register still resolve.
 * The links between orders and documents are sample data, set below.
 *
 * A document shown in a second place (CFL-04) gets `<id>@<where>`: an
 * exhibit `<id>@exhibits`, an order under a document `<order>@<document>`.
 * `caseFileBaseId` strips it.
 */
import type { CourtId } from "@/lib/court/profiles";

import type { CaseFileNode } from "./case-file";

type CategoryId =
  | "synopsis"
  | "complaint"
  | "original-filing"
  | "vakalatnamas"
  | "affidavits"
  | "applications"
  | "orders"
  | "judgment"
  | "roznama"
  | "roznamas"
  | "recorded-statements"
  | "processes"
  | "bail-bonds"
  | "payment-receipts"
  | "other-documents"
  | "exhibits"
  | "all-documents";

const CATEGORY_LABEL: Record<CategoryId, string> = {
  synopsis: "Synopsis",
  complaint: "Complaint",
  "original-filing": "Original filing documents",
  vakalatnamas: "Vakalatnamas",
  affidavits: "Affidavits",
  applications: "Applications",
  orders: "Orders",
  judgment: "Judgment",
  roznama: "Consolidated Roznama",
  roznamas: "Individual Roznama PDFs",
  "recorded-statements": "Recorded statements",
  processes: "Processes",
  "bail-bonds": "Bail bonds",
  "payment-receipts": "Payment receipts",
  "other-documents": "Other documents",
  exhibits: "Exhibits",
  "all-documents": "All documents",
};

/** Categories whose documents can be marked as evidence (§1.2). */
const MARKABLE: ReadonlySet<CategoryId> = new Set([
  "original-filing",
  "affidavits",
  "applications",
  "recorded-statements",
  "other-documents",
]);

/** Synopsis, Complaint, Judgment and Consolidated Roznama hold one document, numbered as the section (CFL-02). */
const SINGLE: ReadonlySet<CategoryId> = new Set(["synopsis", "complaint", "judgment", "roznama"]);

const PDF = {
  complaint: "/case-file/01-complaint.pdf",
  initialFilings: "/case-file/02-initial-filings.pdf",
  affidavits: "/case-file/03-affidavits.pdf",
  vakalats: "/case-file/04-vakalats.pdf",
  evidenceComplainant: "/case-file/05-evidence-of-complainant.pdf",
  evidenceAccused: "/case-file/06-evidence-of-accused.pdf",
  paymentReceipts: "/case-file/07-payment-receipts.pdf",
  examinationAccused: "/case-file/08-examination-of-accused.pdf",
  orders: "/case-file/09-orders.pdf",
} as const;

type Doc = {
  id: string;
  name: string;
  href: string;
  page?: number;
  docket?: boolean;
  category: CategoryId;
  /** Orders: the documents the order is linked to (§1.1). */
  links?: string[];
  /** A document submitted with an application or bail bond: that document's id. */
  parent?: string;
  /** An objection: the application it objects to (CFL-05). */
  objectsTo?: string;
  /** An execution report: the process it reports on. */
  reportOn?: string;
  /** The day it came into the case, where its name carries no date: the PDF's own document date. */
  filed?: string;
};

/**
 * Every document in the pack, by category, each category in the order the
 * documents came into the case (CFL-02). Dates are the PDFs' own.
 */
const DOCUMENTS: Doc[] = [
  {
    id: "synopsis",
    name: "Synopsis",
    href: "/case-file/19-synopsis.pdf",
    category: "synopsis",
    filed: "12 June 2025",
  },
  {
    id: "complaint",
    name: "Complaint",
    href: PDF.complaint,
    category: "complaint",
    filed: "12 June 2025",
  },

  /* Upload-slot names in e-filing's order (efiling.md §14, DSB-23); one file
     per slot, so no number. */
  {
    id: "dishonoured-cheque",
    filed: "12 June 2025",
    name: "Cheque",
    href: PDF.initialFilings,
    page: 4,
    category: "original-filing",
  },
  {
    id: "cheque-return-memo",
    filed: "12 June 2025",
    name: "Cheque return memo",
    href: PDF.initialFilings,
    page: 5,
    category: "original-filing",
  },
  {
    id: "legal-demand-notice",
    filed: "12 June 2025",
    name: "Legal Demand Notice",
    href: PDF.initialFilings,
    page: 2,
    category: "original-filing",
  },
  {
    id: "proof-of-dispatch",
    filed: "12 June 2025",
    name: "Proof of dispatch of demand notice",
    href: PDF.initialFilings,
    page: 3,
    category: "original-filing",
  },

  /* Named for the litigant, not the advocate. */
  {
    id: "vakalatnama-1",
    filed: "30 June 2025",
    name: "Vakalatnama - Sunil Varghese",
    href: PDF.vakalats,
    page: 3,
    category: "vakalatnamas",
  },
  {
    id: "vakalatnama-2",
    filed: "12 August 2025",
    name: "Vakalatnama - Anand Traders",
    href: PDF.vakalats,
    page: 4,
    category: "vakalatnamas",
  },

  /* Only affidavits submitted directly. The section 223 and 225 BNSS
     affidavits were made in e-filing, so they are part of the complaint
     (§1, row 5), not documents of their own. */
  {
    id: "pw1-chief-affidavit-145",
    filed: "10 September 2025",
    name: "PW-1 chief affidavit under section 145 of the Negotiable Instruments Act",
    href: PDF.affidavits,
    page: 4,
    category: "affidavits",
  },
  {
    id: "affidavit-pw2",
    filed: "11 September 2025",
    name: "Chief affidavit of PW-2",
    href: "/case-file/13-affidavit-pw2.pdf",
    category: "affidavits",
  },

  /* In the order filed, by the dates on the applications. */
  /* The pack gives this pending application no number. */
  {
    id: "application-production-return-memo",
    filed: "8 August 2025",
    name: "Production of documents",
    href: "/case-file/17-application-production-return-memo.pdf",
    category: "applications",
  },
  {
    id: "application-withdrawal",
    filed: "10 August 2025",
    name: "Application for withdrawal - CMP/241/2025",
    href: "/case-file/16-application-withdrawal.pdf",
    category: "applications",
  },
  {
    id: "application-additional-witnesses",
    filed: "11 August 2025",
    name: "Application for adding witnesses - CMP/236/2025",
    href: "/case-file/15-application-additional-witnesses.pdf",
    category: "applications",
  },
  {
    id: "application-bail",
    filed: "12 August 2025",
    name: "Bail - CMP/287/2025",
    href: "/case-file/22-application-documents.pdf",
    page: 2,
    category: "applications",
  },
  /* Bail's fixed attachments, named by their field (application-lifecycle.md); one surety, so no number. */
  {
    id: "bail-surety-id",
    filed: "12 August 2025",
    name: "Document attached: Surety ID proof",
    href: "/case-file/22-application-documents.pdf",
    page: 3,
    category: "applications",
    parent: "application-bail",
  },
  {
    id: "bail-solvency",
    filed: "12 August 2025",
    name: "Document attached: Proof of solvency",
    href: "/case-file/22-application-documents.pdf",
    page: 4,
    category: "applications",
    parent: "application-bail",
  },
  {
    id: "application-advancement",
    filed: "8 September 2025",
    name: "Advance (prepone) - CMP/214/2025",
    href: "/case-file/14-application-advancement.pdf",
    category: "applications",
  },
  /* A supporting document, named by the filer. */
  {
    id: "advancement-bank-letter",
    filed: "5 September 2025",
    name: "Document attached: Letter from the bank on PW-2's transfer",
    href: "/case-file/22-application-documents.pdf",
    page: 5,
    category: "applications",
    parent: "application-advancement",
  },
  {
    id: "objection-advancement",
    filed: "11 September 2025",
    name: "Objection - CMP/214/2025",
    href: "/case-file/22-application-documents.pdf",
    page: 6,
    category: "applications",
    objectsTo: "application-advancement",
  },

  ...[
    /* Sample links, each to documents the order deals with. */
    {
      id: "order-cognizance",
      title: "Order taking cognizance",
      date: "3 July 2025",
      links: ["complaint"],
    },
    {
      id: "order-issuing-summons",
      title: "Order issuing summons",
      date: "7 July 2025",
      links: ["process-summons", "summons-payment-receipt"],
    },
    {
      id: "order-appearance-plea-bail",
      title: "Order on appearance, plea and bail",
      date: "12 August 2025",
      links: [
        "application-withdrawal",
        "application-additional-witnesses",
        "application-bail",
        "plea",
        "bail-bond",
        "vakalatnama-2",
      ],
    },
    {
      id: "order-day-evidence-complainant",
      title: "Order of the day, complainant evidence",
      date: "15 September 2025",
      links: [
        "pw1-chief-affidavit-145",
        "application-advancement",
        "witness-deposition-pw1",
        "process-summons-pw2-rpad",
        "process-summons-pw2-hand",
      ],
    },
    {
      id: "order-closing-complainant-evidence",
      title: "Order closing complainant evidence",
      date: "3 November 2025",
      links: [
        "affidavit-pw2",
        "witness-deposition-pw2",
        "process-summons-pw2-hand",
        "exhibit-index-p1-p6",
      ],
    },
    {
      id: "order-day-351-examination",
      title: "Order of the day, section 351 examination",
      date: "1 December 2025",
      links: ["questionnaire-351-bnss", "signed-statement-accused"],
    },
    {
      id: "order-closing-defence-evidence",
      title: "Order closing defence evidence",
      date: "2 February 2026",
      links: ["witness-deposition-dw1", "exhibit-index-d1-d3"],
    },
    {
      id: "order-reserving-judgment",
      title: "Order reserving judgment",
      date: "6 April 2026",
      links: [],
    },
  ].map((order, index): Doc => ({
    id: order.id,
    name: `Order: ${order.title} - ${order.date}`,
    href: PDF.orders,
    page: index + 2,
    docket: false,
    category: "orders",
    links: order.links,
  })),
  {
    id: "judgment",
    name: "Order: Judgment and sentence order - 5 May 2026",
    href: PDF.orders,
    page: 10,
    docket: false,
    category: "judgment",
  },

  /* Gujarat: one document with a table of all the Roznamas on the case. Its format
     is not yet set (case-file.md Q-12), so the PDF is a placeholder. */
  {
    id: "roznama-table",
    name: "Consolidated Roznama",
    href: "/case-file/24-roznama-table.pdf",
    docket: false,
    category: "roznama",
  },

  /* Gujarat: the Roznama of each order, and a Roznama-type order for each
     hearing that had no other order. Neither is linked to documents. */
  ...[
    "3 July 2025",
    "7 July 2025",
    "12 August 2025",
    "15 September 2025",
    "6 October 2025",
    "3 November 2025",
    "1 December 2025",
    "12 January 2026",
    "2 February 2026",
    "16 March 2026",
    "6 April 2026",
    "5 May 2026",
  ].map((date, index): Doc => ({
    id: `roznama-${index + 1}`,
    name: `Roznama - ${date}`,
    href: "/case-file/20-roznamas.pdf",
    page: index + 2,
    docket: false,
    category: "roznamas",
  })),

  /* Plea, the depositions and the examination of the accused, in the order recorded. */
  {
    id: "plea",
    filed: "12 August 2025",
    name: "Plea record",
    href: PDF.examinationAccused,
    page: 2,
    category: "recorded-statements",
  },
  {
    id: "witness-deposition-pw1",
    filed: "15 September 2025",
    name: "Deposition of PW-1",
    href: PDF.evidenceComplainant,
    page: 2,
    category: "recorded-statements",
  },
  {
    id: "witness-deposition-pw2",
    filed: "3 November 2025",
    name: "Deposition of PW-2",
    href: PDF.evidenceComplainant,
    page: 3,
    category: "recorded-statements",
  },
  {
    id: "questionnaire-351-bnss",
    filed: "1 December 2025",
    name: "Questionnaire under section 351 BNSS",
    href: PDF.examinationAccused,
    page: 3,
    category: "recorded-statements",
  },
  {
    id: "witness-deposition-dw1",
    filed: "12 January 2026",
    name: "Deposition of DW-1",
    href: PDF.evidenceAccused,
    page: 3,
    category: "recorded-statements",
  },

  {
    id: "bail-bond",
    filed: "12 August 2025",
    name: "Bail bond - Anand Traders",
    href: "/case-file/21-bail-bonds.pdf",
    page: 2,
    category: "bail-bonds",
  },
  /* No PRD sets this title yet (case-file.md Q-10); the surety bond's own title stands in. */
  {
    id: "bail-bond-surety",
    filed: "12 August 2025",
    name: "Document attached: Surety bail bond of S. Mohanan",
    href: "/case-file/21-bail-bonds.pdf",
    page: 3,
    category: "bail-bonds",
    parent: "bail-bond",
  },

  /* Each process is one channel (process.md §3): the witness summons to PW-2 went by RPAD
     and By hand on one order. Execution reports sit under their process. */
  {
    id: "process-summons",
    name: "Summons via RPAD - 7 July 2025",
    href: "/case-file/23-processes.pdf",
    page: 2,
    category: "processes",
  },
  {
    id: "report-summons",
    name: "Execution report - 21 July 2025",
    href: "/case-file/23-processes.pdf",
    page: 3,
    category: "processes",
    reportOn: "process-summons",
  },
  {
    id: "process-summons-pw2-rpad",
    name: "Summons via RPAD - 15 September 2025",
    href: "/case-file/23-processes.pdf",
    page: 4,
    category: "processes",
  },
  {
    id: "report-summons-pw2-rpad",
    name: "Execution report - 1 October 2025",
    href: "/case-file/23-processes.pdf",
    page: 5,
    category: "processes",
    reportOn: "process-summons-pw2-rpad",
  },
  {
    id: "process-summons-pw2-hand",
    name: "Summons via By hand - 15 September 2025",
    href: "/case-file/23-processes.pdf",
    page: 6,
    category: "processes",
  },
  {
    id: "report-summons-pw2-hand",
    name: "Execution report - 30 September 2025",
    href: "/case-file/23-processes.pdf",
    page: 7,
    category: "processes",
    reportOn: "process-summons-pw2-hand",
  },

  ...[
    { id: "case-filing-payment", receipt: "RCPT-DUMMY-2025-0001", date: "12 June 2025" },
    { id: "summons-payment-receipt", receipt: "RCPT-DUMMY-2025-0002", date: "4 July 2025" },
    { id: "witness-process-fee", receipt: "RCPT-DUMMY-2025-0003", date: "20 October 2025" },
    { id: "partial-compensation-deposit", receipt: "RCPT-DUMMY-2026-0004", date: "10 May 2026" },
  ].map((item, index): Doc => ({
    id: item.id,
    name: `${item.receipt} - ${item.date}`,
    href: PDF.paymentReceipts,
    page: index + 2,
    category: "payment-receipts",
  })),

  /* The two exhibit indexes came in with applications that are not in this
     pack, so they sit here rather than under an application. */
  {
    id: "exhibit-index-p1-p6",
    filed: "3 November 2025",
    name: "Complainant exhibit index P1–P6",
    href: PDF.evidenceComplainant,
    page: 4,
    category: "other-documents",
  },
  {
    id: "signed-statement-accused",
    filed: "1 December 2025",
    name: "Signed statement of accused",
    href: PDF.examinationAccused,
    page: 4,
    category: "other-documents",
  },
  {
    id: "exhibit-index-d1-d3",
    filed: "2 February 2026",
    name: "Defence exhibit index D1–D3",
    href: PDF.evidenceAccused,
    page: 4,
    category: "other-documents",
  },
  {
    id: "memo-cheque-calculation",
    filed: "24 September 2025",
    name: "Memo of calculation of cheque amount and interest",
    href: "/case-file/10-memo-cheque-calculation.pdf",
    category: "other-documents",
  },

  /* The exhibits the pack's two exhibit indexes list (P5, P6, D1–D3) that
     are not documents above. Each points at the index page that lists it. */
  {
    id: "invoice-delivery-acknowledgement",
    filed: "3 November 2025",
    name: "Invoice and delivery acknowledgement",
    href: PDF.evidenceComplainant,
    page: 4,
    category: "other-documents",
  },
  {
    id: "bank-statement-extract",
    filed: "3 November 2025",
    name: "Bank statement extract",
    href: PDF.evidenceComplainant,
    page: 4,
    category: "other-documents",
  },
  {
    id: "cash-receipt",
    filed: "2 February 2026",
    name: "Cash receipt - 20 April 2025",
    href: PDF.evidenceAccused,
    page: 4,
    category: "other-documents",
  },
  {
    id: "internal-ledger-extract",
    filed: "2 February 2026",
    name: "Internal ledger extract",
    href: PDF.evidenceAccused,
    page: 4,
    category: "other-documents",
  },
  {
    id: "email-printout-reconciliation",
    filed: "2 February 2026",
    name: "Email printout on account reconciliation",
    href: PDF.evidenceAccused,
    page: 4,
    category: "other-documents",
  },
  /* Not in the pack: added so Kerala's court exhibit and material object
     sequences have something in them. */
  {
    id: "bank-record-called-by-court",
    filed: "2 February 2026",
    name: "Account record called for by the court from the drawee bank",
    href: PDF.evidenceAccused,
    page: 4,
    category: "other-documents",
  },
  {
    id: "cheque-book-accused",
    filed: "2 February 2026",
    name: "Cheque book of the accused",
    href: PDF.evidenceAccused,
    page: 4,
    category: "other-documents",
  },
];

type Section = { category: CategoryId };

/**
 * §6.1: the starting format for each state. The two Roznama sections only where the
 * state has Roznamas (order-generation.md §5.3); All documents is Gujarat's custom
 * section (§1, row 18), so Gujarat leaves out Original filing documents and Other
 * documents, which it holds.
 */
const FORMAT: Record<CourtId, Section[]> = {
  gujarat: [
    "synopsis",
    "roznama",
    "exhibits",
    "orders",
    "all-documents",
    "complaint",
    "affidavits",
    "applications",
    "judgment",
    "recorded-statements",
    "processes",
    "bail-bonds",
    "vakalatnamas",
    "payment-receipts",
    "roznamas",
  ].map((category) => ({ category: category as CategoryId })),
  "punjab-haryana": [],
  kerala: [
    "synopsis",
    "complaint",
    "original-filing",
    "affidavits",
    "applications",
    "orders",
    "judgment",
    "recorded-statements",
    "processes",
    "bail-bonds",
    "vakalatnamas",
    "exhibits",
    "other-documents",
    "payment-receipts",
  ].map((category) => ({ category: category as CategoryId })),
};
/* Punjab & Haryana: Kerala's order with Orders moved up, straight after Synopsis. */
FORMAT["punjab-haryana"] = [
  { category: "synopsis" },
  { category: "orders" },
  ...FORMAT.kerala.filter((s) => s.category !== "synopsis" && s.category !== "orders"),
];

type ExhibitSequence = { id: string; label: string; perWitness?: boolean };

/**
 * evidence-marking.md §6: each state's exhibit sequences and their names
 * (which name the sub-sections under Exhibits), in the order its
 * format gives them (CFL-07). A sequence built on the witness number runs
 * separately for each witness, so it gives one sub-section per witness.
 */
const EXHIBIT_SEQUENCES: Record<CourtId, ExhibitSequence[]> = {
  kerala: [
    { id: "Ext.P", label: "Exhibits of the complainant" },
    { id: "Ext.D", label: "Exhibits of the accused" },
    { id: "Ext.C", label: "Court exhibits" },
    { id: "M.O.", label: "Material objects" },
  ],
  gujarat: [{ id: "E", label: "Exhibits" }],
  "punjab-haryana": [
    { id: "E", label: "Other exhibits" },
    { id: "CW", label: "CW", perWitness: true },
    { id: "DW", label: "DW", perWitness: true },
  ],
};

const COPY = "@";

/** The document a node shows, for a copy shown in a second place (CFL-04). */
export function caseFileBaseId(id: string): string {
  return id.split(COPY)[0];
}

/** Whether a document's category lets it be marked as evidence (§1.2). */
export function isMarkableCaseFileDoc(id: string): boolean {
  const doc = DOCUMENTS.find((item) => item.id === caseFileBaseId(id));
  return Boolean(doc && markable(doc));
}

/** §1.2: of an application, only the documents submitted with it can be marked. */
function markable(doc: Doc): boolean {
  if (doc.category === "applications") return Boolean(doc.parent);
  return MARKABLE.has(doc.category);
}

/** A `doc` query value that names a document in this format, or undefined. */
export function caseFileFormatDoc(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return undefined;
  return DOCUMENTS.some((doc) => doc.id === caseFileBaseId(raw)) ? raw : undefined;
}

/** CFL-31: the exhibit number in brackets at the end of the name. */
function named(doc: Doc, exhibit: string | undefined): string {
  return exhibit ? `${doc.name} (${exhibit})` : doc.name;
}

/** The categories Gujarat's All documents takes its documents from (case-file.md §1, row 18). */
const ALL_DOCUMENTS_FROM: ReadonlySet<CategoryId> = new Set([
  "complaint",
  "original-filing",
  "vakalatnamas",
  "affidavits",
  "applications",
  "recorded-statements",
  "bail-bonds",
  "other-documents",
]);

type LinkedKind = "attachments" | "objections" | "reports" | "orders";

/** §6.2, "Linked to each document, in order": the kinds of linked document a section shows under each document. */
const LINKED_KINDS: Partial<Record<CategoryId, LinkedKind[]>> = {
  complaint: ["orders"],
  "original-filing": ["orders"],
  affidavits: ["orders"],
  applications: ["attachments", "objections", "orders"],
  "recorded-statements": ["orders"],
  processes: ["reports", "orders"],
  "bail-bonds": ["attachments", "orders"],
  vakalatnamas: ["orders"],
  exhibits: ["orders"],
  "other-documents": ["orders"],
  "payment-receipts": ["orders"],
};

/** The documents shown under `doc` in a section, in the format's order (CFL-03). */
function linkedTo(doc: Doc, section: CategoryId): Doc[] {
  return (LINKED_KINDS[section] ?? []).flatMap((kind) =>
    DOCUMENTS.filter((item) => {
      if (kind === "attachments") return item.parent === doc.id;
      if (kind === "objections") return item.objectsTo === doc.id;
      if (kind === "reports") return item.reportOn === doc.id;
      return item.category === "orders" && item.links?.includes(doc.id);
    }),
  );
}

/**
 * One document at `number`, with the documents linked to it numbered one
 * level below (CFL-03). Each linked document is a copy, so its id names the
 * node it sits under.
 */
function docNode(
  doc: Doc,
  id: string,
  number: string,
  section: CategoryId,
  exhibitFor: ExhibitFor,
): CaseFileNode {
  const linked = linkedTo(doc, section);
  return {
    id,
    number,
    label: named(doc, exhibitFor(doc.id)),
    href: doc.href,
    page: doc.page,
    docket: doc.docket,
    children:
      linked.length > 0
        ? linked.map((item, index) => ({
            id: `${item.id}${COPY}${id}`,
            number: `${number}.${index + 1}`,
            label: named(item, exhibitFor(item.id)),
            href: item.href,
            page: item.page,
            docket: item.docket,
          }))
        : undefined,
  };
}

function folder(id: string, number: string, label: string, children: CaseFileNode[]): CaseFileNode {
  return { id, number, label, children };
}

function numbered(
  docs: Doc[],
  number: string,
  section: CategoryId,
  exhibitFor: ExhibitFor,
  copyOf?: string,
): CaseFileNode[] {
  return docs.map((doc, index) =>
    docNode(
      doc,
      copyOf ? `${doc.id}${COPY}${copyOf}` : doc.id,
      `${number}.${index + 1}`,
      section,
      exhibitFor,
    ),
  );
}

export type ExhibitFor = (docId: string) => string | undefined;

/**
 * Exhibit numbers are stored as P1, P2 … and D1, D2 … (the marking dialog and
 * the sample register). The case file shows them in the state's own
 * sequences (evidence-marking.md §6). Display only; marking is unchanged.
 * - Kerala: Ext.P1 …, Ext.D1 …
 * - Gujarat: one E1, E2 … run, the complainant's documents first.
 * - Punjab & Haryana: the complainant's documents CW1/n and the accused's
 *   DW1/n. E1, E2 … is a fallback, so nothing is put in it.
 * The sample case's own exhibits come from SAMPLE_EXHIBITS; a document
 * marked in the demo takes the next number after them.
 */
/**
 * The sample case's exhibits in each state's sequences, so every sequence
 * the state has shows in the case file. P1–P6 and D1–D3 are the pack's own
 * exhibit indexes (P1–P5 identified by PW-1, P6 marked through PW-2, D1–D3
 * through DW-1). In Punjab & Haryana, E1, E2 … is a fallback, so the
 * court's document and the material object are not marked there.
 */
const SAMPLE_EXHIBITS: Record<CourtId, Record<string, string>> = {
  kerala: {
    "dishonoured-cheque": "Ext.P1",
    "cheque-return-memo": "Ext.P2",
    "legal-demand-notice": "Ext.P3",
    "proof-of-dispatch": "Ext.P4",
    "invoice-delivery-acknowledgement": "Ext.P5",
    "bank-statement-extract": "Ext.P6",
    "cash-receipt": "Ext.D1",
    "internal-ledger-extract": "Ext.D2",
    "email-printout-reconciliation": "Ext.D3",
    "bank-record-called-by-court": "Ext.C1",
    "cheque-book-accused": "M.O.1",
  },
  gujarat: {
    "dishonoured-cheque": "E1",
    "cheque-return-memo": "E2",
    "legal-demand-notice": "E3",
    "proof-of-dispatch": "E4",
    "invoice-delivery-acknowledgement": "E5",
    "bank-statement-extract": "E6",
    "cash-receipt": "E7",
    "internal-ledger-extract": "E8",
    "email-printout-reconciliation": "E9",
    "bank-record-called-by-court": "E10",
    "cheque-book-accused": "E11",
  },
  "punjab-haryana": {
    "dishonoured-cheque": "CW1/1",
    "cheque-return-memo": "CW1/2",
    "legal-demand-notice": "CW1/3",
    "proof-of-dispatch": "CW1/4",
    "invoice-delivery-acknowledgement": "CW1/5",
    "bank-statement-extract": "CW2/1",
    "cash-receipt": "DW1/1",
    "internal-ledger-extract": "DW1/2",
    "email-printout-reconciliation": "DW1/3",
  },
};

function stateExhibits(court: CourtId, stored: ExhibitFor): ExhibitFor {
  const sample = SAMPLE_EXHIBITS[court];
  /* A document marked in the demo (stored as P/D) takes the next number after the sample's. */
  const next: Record<string, number> = {};
  for (const exhibit of Object.values(sample)) {
    const { group, n } = sequenceOf(exhibit);
    next[group] = Math.max(next[group] ?? 0, n);
  }
  const marked = DOCUMENTS.filter((doc) => !sample[doc.id])
    .flatMap((doc) => {
      const match = /^([PD])(\d+)$/.exec(stored(doc.id) ?? "");
      return match ? [{ id: doc.id, side: match[1], n: Number(match[2]) }] : [];
    })
    .sort((a, b) => (a.side === b.side ? a.n - b.n : a.side === "P" ? -1 : 1));
  const shown = new Map<string, string>(Object.entries(sample));
  for (const { id, side } of marked) {
    const group =
      court === "kerala"
        ? `Ext.${side}`
        : court === "gujarat"
          ? "E"
          : `${side === "P" ? "CW" : "DW"}1`;
    const n = (next[group] = (next[group] ?? 0) + 1);
    shown.set(id, court === "punjab-haryana" ? `${group}/${n}` : `${group}${n}`);
  }
  return (id) => shown.get(id) ?? stored(id);
}

/** The sequence an exhibit number belongs to, the witness for a witness-based one, and its running number. */
function sequenceOf(exhibit: string): { sequence: string; group: string; n: number } {
  const witness = /^(CW|DW)(\d+)\/(\d+)$/.exec(exhibit);
  if (witness)
    return { sequence: witness[1], group: `${witness[1]}${witness[2]}`, n: Number(witness[3]) };
  const plain = /^(Ext\.[PDC]|M\.O\.|E)(\d+)$/.exec(exhibit);
  if (plain) return { sequence: plain[1], group: plain[1], n: Number(plain[2]) };
  return { sequence: "", group: exhibit, n: 0 };
}

/** The day a document came into the case: its own date, or the date its name ends with. */
function filedOn(doc: Doc): number {
  const date = doc.filed ?? /(\d{1,2} [A-Z][a-z]+ \d{4})$/.exec(doc.name)?.[1];
  return date ? Date.parse(date) : Number.POSITIVE_INFINITY;
}

/**
 * The case file for a state, numbered as shown (CFL-01, CFL-02, CFL-08).
 * `exhibitFor` gives a document's exhibit number, if it has one.
 */
export function caseFileTree(court: CourtId, storedExhibitFor: ExhibitFor): CaseFileNode[] {
  const exhibitFor = stateExhibits(court, storedExhibitFor);
  return FORMAT[court].map(({ category }, index): CaseFileNode => {
    const number = String(index + 1);
    const label = CATEGORY_LABEL[category];

    if (category === "exhibits") {
      /* CFL-07: one sub-section per sequence used on the case, in the state's
         order; CFL-09: exhibit-number order within each. */
      const marked = DOCUMENTS.filter((doc) => markable(doc) && exhibitFor(doc.id));
      const seq = (doc: Doc) => sequenceOf(exhibitFor(doc.id) ?? "");
      const groups: { id: string; label: string; docs: Doc[] }[] = [];
      for (const sequence of EXHIBIT_SEQUENCES[court]) {
        const inSequence = marked.filter((doc) => seq(doc).sequence === sequence.id);
        if (sequence.perWitness) {
          const witnesses = [...new Set(inSequence.map((doc) => seq(doc).group))].sort(
            (a, b) => Number(a.slice(sequence.id.length)) - Number(b.slice(sequence.id.length)),
          );
          for (const witness of witnesses) {
            groups.push({
              id: witness,
              label: `Exhibits through ${witness}`,
              docs: inSequence.filter((doc) => seq(doc).group === witness),
            });
          }
        } else if (inSequence.length > 0) {
          groups.push({ id: sequence.id, label: sequence.label, docs: inSequence });
        }
      }
      /* CFL-07: a state with only one sequence has no sub-sections; its exhibits
         are numbered directly under Exhibits. */
      if (EXHIBIT_SEQUENCES[court].length === 1) {
        const docs = groups.flatMap((group) => group.docs).sort((a, b) => seq(a).n - seq(b).n);
        return folder(
          category,
          number,
          label,
          numbered(docs, number, category, exhibitFor, category),
        );
      }
      return folder(
        category,
        number,
        label,
        groups.map((group, groupIndex) => {
          const sub = `${number}.${groupIndex + 1}`;
          const docs = [...group.docs].sort((a, b) => seq(a).n - seq(b).n);
          const id = `${category}-${group.id.replace(/[^A-Za-z0-9]/g, "")}`;
          return folder(id, sub, group.label, numbered(docs, sub, category, exhibitFor, category));
        }),
      );
    }

    if (category === "all-documents") {
      /* §1, row 18: the documents of these categories in one sequence, in the
         order they came into the case, not grouped by category. On the same day,
         the order of the list above: the complaint, then the documents filed with
         it in filing order. Under each, what its own section shows under it. */
      const all = DOCUMENTS.map((doc, order) => ({ doc, order }))
        .filter(
          ({ doc }) =>
            ALL_DOCUMENTS_FROM.has(doc.category) && !doc.parent && !doc.objectsTo && !doc.reportOn,
        )
        .sort((a, b) => filedOn(a.doc) - filedOn(b.doc) || a.order - b.order);
      return folder(
        category,
        number,
        label,
        all.map(({ doc }, docIndex) =>
          docNode(
            doc,
            `${doc.id}${COPY}${category}`,
            `${number}.${docIndex + 1}`,
            doc.category,
            exhibitFor,
          ),
        ),
      );
    }

    /* Documents submitted with another sit under it, not in the section's own list. */
    /* Attachments, objections and execution reports sit under the document they belong to. */
    const docs = DOCUMENTS.filter(
      (doc) => doc.category === category && !doc.parent && !doc.objectsTo && !doc.reportOn,
    );

    if (category === "orders") {
      const parts = [
        {
          id: "linked",
          label: "Orders linked to other documents",
          docs: docs.filter((doc) => doc.links?.length),
        },
        {
          id: "independent",
          label: "Independent orders",
          docs: docs.filter((doc) => !doc.links?.length),
        },
      ];
      return folder(
        category,
        number,
        label,
        parts.map((part, partIndex) => {
          const sub = `${number}.${partIndex + 1}`;
          return folder(
            `${category}-${part.id}`,
            sub,
            part.label,
            numbered(part.docs, sub, category, exhibitFor),
          );
        }),
      );
    }

    if (SINGLE.has(category) && docs.length === 1) {
      return docNode(docs[0], docs[0].id, number, category, exhibitFor);
    }

    return folder(category, number, label, numbered(docs, number, category, exhibitFor));
  });
}
