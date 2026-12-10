/**
 * The case file in the format set by case-file.md (dristi-be PRDs, v30): sections in
 * the order the state's format gives (§6.2), documents numbered under them (§2), the
 * documents linked to each one level below it (CFL-03), and Exhibits built from the
 * exhibit numbers given on the case (CFL-09, CFL-31).
 *
 * The documents come from the cases repository (`getCaseFile`); this module only lays
 * them out. A document shown in a second place (CFL-04) gets `<id>@<where>`: an exhibit
 * `<id>@exhibits`, an order under a document `<order>@<that node's id>`.
 * `caseFileBaseId` strips it.
 */
import type { CourtId } from "@/lib/court/profiles";

import type { CaseFileNode } from "./case-file";
import type { CaseFileCategory, CaseFileDocument } from "./types";

/** A section of the case file: a category, or Exhibits, which is built from the others. */
type SectionId = CaseFileCategory | "exhibits";

/** The message keys for the case file's section and sub-section names. */
export type CaseFileLabelKey =
  | "casesCaseFile_synopsis"
  | "casesCaseFile_complaint"
  | "casesCaseFile_originalFilingDocuments"
  | "casesCaseFile_vakalatnamas"
  | "casesCaseFile_affidavits"
  | "casesCaseFile_applications"
  | "casesCaseFile_orders"
  | "casesCaseFile_judgment"
  | "casesCaseFile_roznamas"
  | "casesCaseFile_recordedStatements"
  | "casesCaseFile_processes"
  | "casesCaseFile_bailBonds"
  | "casesCaseFile_paymentReceipts"
  | "casesCaseFile_otherDocuments"
  | "casesCaseFile_exhibits"
  | "casesCaseFile_ordersLinkedToOtherDocuments"
  | "casesCaseFile_independentOrders"
  | "casesCaseFile_exhibitsOfTheComplainant"
  | "casesCaseFile_exhibitsOfTheAccused"
  | "casesCaseFile_courtExhibits"
  | "casesCaseFile_materialObjects"
  | "casesCaseFile_otherExhibits"
  | "casesCaseFile_exhibitsThroughWitness";

/** Turns a label key into text in the reader's language. */
export type CaseFileLabel = (key: CaseFileLabelKey, values?: Record<string, string>) => string;

/** A document's exhibit number, if it has one. */
export type ExhibitFor = (docId: string) => string | undefined;

const SECTION_LABEL: Record<SectionId, CaseFileLabelKey> = {
  synopsis: "casesCaseFile_synopsis",
  complaint: "casesCaseFile_complaint",
  "original-filing": "casesCaseFile_originalFilingDocuments",
  vakalatnamas: "casesCaseFile_vakalatnamas",
  affidavits: "casesCaseFile_affidavits",
  applications: "casesCaseFile_applications",
  orders: "casesCaseFile_orders",
  judgment: "casesCaseFile_judgment",
  roznamas: "casesCaseFile_roznamas",
  "recorded-statements": "casesCaseFile_recordedStatements",
  processes: "casesCaseFile_processes",
  "bail-bonds": "casesCaseFile_bailBonds",
  "payment-receipts": "casesCaseFile_paymentReceipts",
  "other-documents": "casesCaseFile_otherDocuments",
  exhibits: "casesCaseFile_exhibits",
};

/** Categories whose documents can be marked as evidence (§1.2). */
const MARKABLE: ReadonlySet<CaseFileCategory> = new Set([
  "original-filing",
  "affidavits",
  "applications",
  "recorded-statements",
  "other-documents",
]);

/** Synopsis, Complaint and Judgment hold one document, numbered as the section (CFL-02). */
const SINGLE: ReadonlySet<SectionId> = new Set(["synopsis", "complaint", "judgment"]);

/** §6.2: Gujarat's starting format. */
const GUJARAT: SectionId[] = [
  "synopsis",
  "roznamas",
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
];

/** §6.2 and §6.1: Kerala is Gujarat's order without Roznamas, a section only where Roznama is a separate document. */
const KERALA = GUJARAT.filter((section) => section !== "roznamas");

/** Punjab & Haryana: Kerala's order with Orders moved up, straight after Synopsis. */
const PUNJAB_HARYANA: SectionId[] = [
  "synopsis",
  "orders",
  ...KERALA.filter((section) => section !== "synopsis" && section !== "orders"),
];

const FORMAT: Record<CourtId, SectionId[]> = {
  gujarat: GUJARAT,
  "punjab-haryana": PUNJAB_HARYANA,
  kerala: KERALA,
};

type ExhibitSequence = { id: string; key: CaseFileLabelKey; perWitness?: boolean };

/**
 * evidence-marking.md §6: each state's exhibit sequences and their names (which name
 * the sub-sections under Exhibits), in the order its format gives them (CFL-07). A
 * sequence built on the witness number runs separately for each witness, so it gives
 * one sub-section per witness.
 */
const EXHIBIT_SEQUENCES: Record<CourtId, ExhibitSequence[]> = {
  kerala: [
    { id: "Ext.P", key: "casesCaseFile_exhibitsOfTheComplainant" },
    { id: "Ext.D", key: "casesCaseFile_exhibitsOfTheAccused" },
    { id: "Ext.C", key: "casesCaseFile_courtExhibits" },
    { id: "M.O.", key: "casesCaseFile_materialObjects" },
  ],
  gujarat: [{ id: "E", key: "casesCaseFile_exhibits" }],
  "punjab-haryana": [
    { id: "E", key: "casesCaseFile_otherExhibits" },
    { id: "CW", key: "casesCaseFile_exhibitsThroughWitness", perWitness: true },
    { id: "DW", key: "casesCaseFile_exhibitsThroughWitness", perWitness: true },
  ],
};

/**
 * The sample case's exhibits in each state's sequences, so every sequence the state has
 * shows in the case file. P1–P6 and D1–D3 are the sample pack's own exhibit indexes
 * (P1–P5 identified by PW-1, P6 marked through PW-2, D1–D3 through DW-1). In Punjab &
 * Haryana, E1, E2 … is a fallback, so the court's document and the material object are
 * not marked there. Sample data, keyed by the ids in `case-file-dummy.json`.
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

type LinkedKind = "attachments" | "objections" | "reports" | "orders";

/** §6.2, "Linked to each document, in order": the kinds of linked document a section shows under each document. */
const LINKED_KINDS: Partial<Record<SectionId, LinkedKind[]>> = {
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

const COPY = "@";

/** The document a node shows, for a copy shown in a second place (CFL-04). */
export function caseFileBaseId(id: string): string {
  return id.split(COPY)[0];
}

/** Whether a document's category lets it be marked as evidence (§1.2). */
export function isMarkableCaseFileDoc(documents: CaseFileDocument[], id: string): boolean {
  const doc = documents.find((item) => item.id === caseFileBaseId(id));
  return Boolean(doc && markable(doc));
}

/** §1.2: of an application, only the documents submitted with it can be marked. */
function markable(doc: CaseFileDocument): boolean {
  if (doc.category === "applications") return Boolean(doc.submittedWith);
  return MARKABLE.has(doc.category);
}

/** CFL-31: the exhibit number in brackets at the end of the name. */
function named(doc: CaseFileDocument, exhibitFor: ExhibitFor): string {
  const exhibit = exhibitFor(doc.id);
  return exhibit ? `${doc.name} (${exhibit})` : doc.name;
}

/** The sequence an exhibit number belongs to, the witness for a witness-based one, and its running number. */
function sequenceOf(exhibit: string): { sequence: string; group: string; n: number } {
  const witness = /^(CW|DW)(\d+)\/(\d+)$/.exec(exhibit);
  if (witness) {
    return { sequence: witness[1], group: `${witness[1]}${witness[2]}`, n: Number(witness[3]) };
  }
  const plain = /^(Ext\.[PDC]|M\.O\.|E)(\d+)$/.exec(exhibit);
  if (plain) return { sequence: plain[1], group: plain[1], n: Number(plain[2]) };
  return { sequence: "", group: exhibit, n: 0 };
}

/**
 * Exhibit numbers are stored as P1, P2 … and D1, D2 … (the marking dialog and the
 * Documents register). The case file shows them in the state's own sequences
 * (evidence-marking.md §6). Display only; marking is unchanged.
 * - Kerala: Ext.P1 …, Ext.D1 …
 * - Gujarat: one E1, E2 … run, the complainant's documents first.
 * - Punjab & Haryana: the complainant's documents CW1/n and the accused's DW1/n.
 *   E1, E2 … is a fallback, so nothing is put in it.
 * The sample case's own exhibits come from SAMPLE_EXHIBITS; a document marked in the
 * demo takes the next number in its sequence after them. Exported so Mark as evidence
 * can tell a document that already has a number, whichever way it got it (CFL-31).
 */
export function stateExhibits(
  court: CourtId,
  documents: CaseFileDocument[],
  stored: ExhibitFor,
): ExhibitFor {
  const sample = SAMPLE_EXHIBITS[court];
  const next: Record<string, number> = {};
  for (const exhibit of Object.values(sample)) {
    const { group, n } = sequenceOf(exhibit);
    next[group] = Math.max(next[group] ?? 0, n);
  }
  const marked = documents
    .filter((doc) => !sample[doc.id])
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

/**
 * The case file for a state, numbered as shown (CFL-01, CFL-02, CFL-08). `documents`
 * are in the order each came into the case; `label` names sections in the reader's
 * language.
 */
export function caseFileTree(
  court: CourtId,
  documents: CaseFileDocument[],
  storedExhibitFor: ExhibitFor,
  label: CaseFileLabel,
): CaseFileNode[] {
  const exhibitFor = stateExhibits(court, documents, storedExhibitFor);

  /** The documents shown under `doc` in a section, in the format's order (CFL-03). */
  function linkedTo(doc: CaseFileDocument, section: SectionId): CaseFileDocument[] {
    return (LINKED_KINDS[section] ?? []).flatMap((kind) =>
      documents.filter((item) => {
        if (kind === "attachments") return item.submittedWith === doc.id;
        if (kind === "objections") return item.objectsTo === doc.id;
        if (kind === "reports") return item.reportOn === doc.id;
        return item.category === "orders" && item.linkedTo?.includes(doc.id);
      }),
    );
  }

  /** One document at `number`, with its linked documents one level below. */
  function docNode(
    doc: CaseFileDocument,
    id: string,
    number: string,
    section: SectionId,
  ): CaseFileNode {
    const linked = linkedTo(doc, section);
    return {
      id,
      number,
      label: named(doc, exhibitFor),
      href: doc.href,
      page: doc.page,
      docket: doc.docket,
      children:
        linked.length > 0
          ? linked.map((item, index) => ({
              id: `${item.id}${COPY}${id}`,
              number: `${number}.${index + 1}`,
              label: named(item, exhibitFor),
              href: item.href,
              page: item.page,
              docket: item.docket,
            }))
          : undefined,
    };
  }

  function numbered(
    docs: CaseFileDocument[],
    number: string,
    section: SectionId,
    copyOf?: string,
  ): CaseFileNode[] {
    return docs.map((doc, index) =>
      docNode(
        doc,
        copyOf ? `${doc.id}${COPY}${copyOf}` : doc.id,
        `${number}.${index + 1}`,
        section,
      ),
    );
  }

  function folder(
    id: string,
    number: string,
    key: CaseFileLabelKey,
    children: CaseFileNode[],
    values?: Record<string, string>,
  ): CaseFileNode {
    return { id, number, label: label(key, values), children };
  }

  return FORMAT[court].map((section, index): CaseFileNode => {
    const number = String(index + 1);
    const key = SECTION_LABEL[section];

    if (section === "exhibits") {
      /* CFL-07: one sub-section per sequence used on the case, in the state's order;
         CFL-09: exhibit-number order within each. */
      const marked = documents.filter((doc) => markable(doc) && exhibitFor(doc.id));
      const seq = (doc: CaseFileDocument) => sequenceOf(exhibitFor(doc.id) ?? "");
      const groups: {
        id: string;
        key: CaseFileLabelKey;
        values?: Record<string, string>;
        docs: CaseFileDocument[];
      }[] = [];
      for (const sequence of EXHIBIT_SEQUENCES[court]) {
        const inSequence = marked.filter((doc) => seq(doc).sequence === sequence.id);
        if (sequence.perWitness) {
          const witnesses = [...new Set(inSequence.map((doc) => seq(doc).group))].sort(
            (a, b) => Number(a.slice(sequence.id.length)) - Number(b.slice(sequence.id.length)),
          );
          for (const witness of witnesses) {
            groups.push({
              id: witness,
              key: sequence.key,
              values: { witness },
              docs: inSequence.filter((doc) => seq(doc).group === witness),
            });
          }
        } else if (inSequence.length > 0) {
          groups.push({ id: sequence.id, key: sequence.key, docs: inSequence });
        }
      }
      return folder(
        section,
        number,
        key,
        groups.map((group, groupIndex) => {
          const sub = `${number}.${groupIndex + 1}`;
          const docs = [...group.docs].sort((a, b) => seq(a).n - seq(b).n);
          return folder(
            `${section}-${group.id.replace(/[^A-Za-z0-9]/g, "")}`,
            sub,
            group.key,
            numbered(docs, sub, section, section),
            group.values,
          );
        }),
      );
    }

    /* Attachments, objections and execution reports sit under the document they belong to. */
    const docs = documents.filter(
      (doc) => doc.category === section && !doc.submittedWith && !doc.objectsTo && !doc.reportOn,
    );

    if (section === "orders") {
      const parts = [
        {
          id: "linked",
          key: "casesCaseFile_ordersLinkedToOtherDocuments",
          docs: docs.filter((doc) => doc.linkedTo?.length),
        },
        {
          id: "independent",
          key: "casesCaseFile_independentOrders",
          docs: docs.filter((doc) => !doc.linkedTo?.length),
        },
      ] as const;
      return folder(
        section,
        number,
        key,
        parts.map((part, partIndex) => {
          const sub = `${number}.${partIndex + 1}`;
          return folder(`${section}-${part.id}`, sub, part.key, numbered(part.docs, sub, section));
        }),
      );
    }

    if (SINGLE.has(section) && docs.length === 1) {
      return docNode(docs[0], docs[0].id, number, section);
    }

    return folder(section, number, key, numbered(docs, number, section));
  });
}
