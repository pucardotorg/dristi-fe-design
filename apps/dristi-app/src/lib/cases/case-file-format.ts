/**
 * The case file in the format set by case-file.md (dristi-be PRDs, v42): sections in
 * the order the state's format gives (§6.1, §6.2), documents numbered under them (§2),
 * the documents linked to each one level below it (CFL-03), Exhibits built from the
 * exhibit numbers given on the case (CFL-09, CFL-31), and Gujarat's All documents
 * (§1, row 18).
 *
 * The documents come from the cases repository (`getCaseFile`); this module only lays
 * them out. A document shown in a second place (CFL-04) gets `<id>@<where>`: an exhibit
 * `<id>@exhibits`, an order under a document `<order>@<that node's id>`.
 * `caseFileBaseId` strips it.
 */
import type { CourtId } from "@/lib/court/profiles";

import type { CaseFileNode } from "./case-file";
import type { CaseFileCategory, CaseFileDocument } from "./types";

/**
 * A section of the case file: a category, or one built from the others: Exhibits, and
 * Gujarat's All documents.
 */
type SectionId = CaseFileCategory | "exhibits" | "all-documents";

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
  | "casesCaseFile_roznama"
  | "casesCaseFile_roznamas"
  | "casesCaseFile_recordedStatements"
  | "casesCaseFile_processes"
  | "casesCaseFile_bailBonds"
  | "casesCaseFile_paymentReceipts"
  | "casesCaseFile_otherDocuments"
  | "casesCaseFile_exhibits"
  | "casesCaseFile_allDocuments"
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

/**
 * A document's exhibit number, if it has one. `null` says it has none, whatever the sample
 * case gives it: one that was unmarked by order.
 */
export type ExhibitFor = (docId: string) => string | null | undefined;

const SECTION_LABEL: Record<SectionId, CaseFileLabelKey> = {
  synopsis: "casesCaseFile_synopsis",
  complaint: "casesCaseFile_complaint",
  "original-filing": "casesCaseFile_originalFilingDocuments",
  vakalatnamas: "casesCaseFile_vakalatnamas",
  affidavits: "casesCaseFile_affidavits",
  applications: "casesCaseFile_applications",
  orders: "casesCaseFile_orders",
  judgment: "casesCaseFile_judgment",
  roznama: "casesCaseFile_roznama",
  roznamas: "casesCaseFile_roznamas",
  "recorded-statements": "casesCaseFile_recordedStatements",
  processes: "casesCaseFile_processes",
  "bail-bonds": "casesCaseFile_bailBonds",
  "payment-receipts": "casesCaseFile_paymentReceipts",
  "other-documents": "casesCaseFile_otherDocuments",
  exhibits: "casesCaseFile_exhibits",
  "all-documents": "casesCaseFile_allDocuments",
};

/** Categories whose documents can be marked as evidence (§1.2). */
const MARKABLE: ReadonlySet<CaseFileCategory> = new Set([
  "original-filing",
  "affidavits",
  "applications",
  "recorded-statements",
  "other-documents",
]);

/** Synopsis, Complaint, Judgment and Consolidated Roznama hold one document, numbered as the section (CFL-02). */
const SINGLE: ReadonlySet<SectionId> = new Set(["synopsis", "complaint", "judgment", "roznama"]);

/**
 * §6.1: Gujarat's starting format. The two Roznama sections only where the state has
 * Roznamas (order-generation.md §5.3). All documents is Gujarat's custom section (§1,
 * row 18), so Gujarat leaves out Original filing documents and Other documents, which
 * it holds.
 */
const GUJARAT: SectionId[] = [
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
];

/** §6.1: Kerala's starting format. No Roznama sections: Kerala has no Roznamas. */
const KERALA: SectionId[] = [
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
];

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

/** The categories Gujarat's All documents takes its documents from (case-file.md §1, row 18). */
const ALL_DOCUMENTS_FROM: ReadonlySet<CaseFileCategory> = new Set([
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

/** The day a document came into the case: its `filed` date, or the date its name ends with. */
function filedOn(doc: CaseFileDocument): number {
  const date = doc.filed ?? /(\d{1,2} [A-Z][a-z]+ \d{4})$/.exec(doc.name)?.[1];
  return date ? Date.parse(date) : Number.POSITIVE_INFINITY;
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
 * A document's exhibit number for a state: the one the case has for it, or, where the
 * case says nothing about it, the sample case's own (evidence-marking.md §6).
 */
export function stateExhibits(
  court: CourtId,
  stored: ExhibitFor,
): (docId: string) => string | undefined {
  const sample = SAMPLE_EXHIBITS[court];
  return (id) => {
    const number = stored(id);
    return number === undefined ? sample[id] : (number ?? undefined);
  };
}

/** The exhibit numbers the sample case opens with, by case file document id. */
export function openingExhibits(court: CourtId): Readonly<Record<string, string>> {
  return SAMPLE_EXHIBITS[court];
}

/**
 * One series a document can be marked into (EVM-08 to EVM-10): a state's sequence, or,
 * for a sequence built on the witness number, that sequence for one witness. `key`
 * names it as the case file names its sub-section (CFL-07).
 */
export type ExhibitSeries = {
  id: string;
  key: CaseFileLabelKey;
  /** For a witness-based series: the witness number it runs under, such as CW1. */
  witness?: string;
};

/**
 * The series the state offers when marking (EVM-09), in its format's order (§6). A
 * witness-based sequence is offered once for each witness who has a number in it
 * (EVM-10, EVM-23).
 */
export function exhibitSeries(court: CourtId, witnessNumbers: string[]): ExhibitSeries[] {
  return EXHIBIT_SEQUENCES[court].flatMap((sequence) =>
    sequence.perWitness
      ? witnessNumbers
          .filter((witness) => new RegExp(`^${sequence.id}\\d+$`).test(witness))
          .map((witness) => ({ id: witness, key: sequence.key, witness }))
      : [{ id: sequence.id, key: sequence.key }],
  );
}

/**
 * The numbers documents marked together take in one series (EVM-03, EVM-04): the next
 * ones after the highest already given in it on the case, so a number is never given
 * twice (EVM-11).
 */
export function nextExhibitNumbers(
  taken: readonly string[],
  series: ExhibitSeries,
  count: number,
): string[] {
  const highest = taken.reduce((max, number) => {
    const { group, n } = sequenceOf(number);
    return group === series.id ? Math.max(max, n) : max;
  }, 0);
  return Array.from({ length: count }, (_, index) =>
    series.witness
      ? `${series.witness}/${highest + index + 1}`
      : `${series.id}${highest + index + 1}`,
  );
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
  const exhibitFor = stateExhibits(court, storedExhibitFor);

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
      /* CFL-07: a state with only one sequence has no sub-sections; its exhibits are
         numbered directly under Exhibits. */
      if (EXHIBIT_SEQUENCES[court].length === 1) {
        const docs = groups.flatMap((group) => group.docs).sort((a, b) => seq(a).n - seq(b).n);
        return folder(section, number, key, numbered(docs, number, section, section));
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

    if (section === "all-documents") {
      /* §1, row 18: the documents of these categories in one sequence, in the order they
         came into the case, not grouped by category. On the same day, the order they
         came in: the complaint, then the documents filed with it in filing order. Under
         each, what its own section shows under it. */
      const all = documents
        .map((doc, order) => ({ doc, order }))
        .filter(
          ({ doc }) =>
            ALL_DOCUMENTS_FROM.has(doc.category) &&
            !doc.submittedWith &&
            !doc.objectsTo &&
            !doc.reportOn,
        )
        .sort((a, b) => filedOn(a.doc) - filedOn(b.doc) || a.order - b.order);
      return folder(
        section,
        number,
        key,
        all.map(({ doc }, docIndex) =>
          docNode(doc, `${doc.id}${COPY}${section}`, `${number}.${docIndex + 1}`, doc.category),
        ),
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
