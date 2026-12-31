/**
 * The Documents step as the filer sees it, and as the court's list prints it.
 *
 * The files stay where they always were — intake slots, and the list of documents' custom
 * rows (`case-documents.ts`) — so nothing is migrated. This reads the list of documents
 * back in its own groups and order (`buildDocumentGroups`), which is the court's print
 * order (PRD §16.4 3.2: the screen order *is* the print order): "Case details" (each
 * cheque and its memo, each notice and its proofs, the proof of debt, then the case's
 * own other documents), then one group per complainant (ID card, power of attorney, PoA
 * holder's ID card, Vakalatnama, then that complainant's own other documents). An "other
 * document" stays in the group it was added to (owner, 2026-12-03).
 *
 * Every way into a document (the step, a section's panel) acts on the same item, so a
 * file added beside the Cheque form is the one the step shows.
 */

import { DEBIT_RETURN_MEMO_HINT, DOC_HINTS } from "./blank";
import { targetForRow, type DocumentTarget } from "./case-documents";
import { documentsProgress, resolveIntakeSlot } from "./selectors";
import type {
  CaseDocument,
  FilingDraft,
  IntakeDocType,
  IntakeSlot,
  StepId,
  StoredFileRef,
} from "./types";

/** The list group's id: "case", or a complainant's ("complainant-2"). */
export type ChecklistGroupId = string;

export type ChecklistItem = {
  /** Stable across renders: the list row's id, or the slot key for a slot with no row. */
  id: string;
  /** Where the file is kept and saved from. */
  target: DocumentTarget;
  /** The list row behind it, if any; holds the "Natively digital" tick. */
  rowId?: string;
  /** The draft's own list group the row sits in, for a host that hides some (bulk filing). */
  sourceGroup?: string;
  name: string;
  /**
   * The name without the record it belongs to ("Cheque" for "Cheque 2", "ID card" for
   * "ID card · Complainant 2"), for where that record's label is already shown beside it.
   * The same as `name` for a document that belongs to no one record.
   */
  shortName: string;
  /**
   * Its number in the court's printed list of documents (PRD §16.4 3.2: "S. No."): counted
   * over the documents with a file, in this order. Absent while it has no file, because
   * it will not print.
   */
  printNumber?: number;
  /** What the slot asks for, kept from the old intake screen. */
  hint?: string;
  required: boolean;
  file: StoredFileRef | null;
  syncing: boolean;
  syncError?: string;
  /** The readability check (`readability.ts`): "bad" warns, never blocks. */
  quality: CaseDocument["quality"];
  digital: boolean;
  /** An "Other document": typed name, renamed and removed by the filer. */
  custom: boolean;
  /** The section whose record this document belongs to, if any. */
  step?: StepId;
  /** Which record of that section (0-based); `undefined` for one that belongs to all. */
  record?: number;
};

export type ChecklistGroup = {
  id: ChecklistGroupId;
  /** "Case details", or one complainant's documents. */
  kind: "case" | "complainant";
  /** For a complainant's group, which complainant (0-based). */
  record?: number;
  items: ChecklistItem[];
};

/** The section a slot's document is about, if any. */
function stepOf(docType: IntakeDocType): StepId | undefined {
  switch (docType) {
    case "cheque-front":
    case "return-memo":
      return "cheque";
    case "demand-notice":
    case "dispatch-proof":
    case "delivery-proof":
    case "notice-reply":
    case "supporting":
      return "demand-notice";
    case "id-proof":
    case "poa":
    case "poa-holder-id-proof":
      return "complainant";
    case "vakalatnama":
      return "advocate";
    default:
      return undefined;
  }
}

/**
 * The words a slot's name carries for its record, as `buildDocumentGroups` (`blank.ts`)
 * adds them: " 2" for a cheque's or a notice's, " · Complainant 2" for a complainant's.
 */
function recordSuffix(draft: Pick<FilingDraft, "intake">, key: string): string | undefined {
  for (const groups of [draft.intake.cheques, draft.intake.notices]) {
    const group = groups.find((g) => g.slots.some((s) => s.key === key));
    if (group) return ` ${group.n}`;
  }
  const i = draft.intake.parties.findIndex((g) => g.slots.some((s) => s.key === key));
  return i === -1 ? undefined : ` · Complainant ${i + 1}`;
}

/** A name without its record's words; one record alone carries none, so it is unchanged. */
function withoutRecord(name: string, suffix: string | undefined): string {
  return suffix && name.endsWith(suffix) ? name.slice(0, -suffix.length) : name;
}

/** The record (0-based) a slot belongs to: its group's place among its kind's groups. */
function recordOf(draft: Pick<FilingDraft, "intake">, key: string): number | undefined {
  for (const groups of [draft.intake.cheques, draft.intake.notices, draft.intake.parties]) {
    const i = groups.findIndex((g) => g.slots.some((s) => s.key === key));
    if (i !== -1) return i;
  }
  return undefined;
}

function fromSlot(
  draft: Pick<FilingDraft, "intake">,
  slot: IntakeSlot,
  row?: CaseDocument,
  sourceGroup?: string,
): ChecklistItem {
  const name = row?.name ?? slot.label;
  return {
    id: row?.id ?? slot.key,
    target: { kind: "slot", key: slot.key },
    rowId: row?.id,
    sourceGroup,
    name,
    shortName: withoutRecord(name, recordSuffix(draft, slot.key)),
    hint: slot.desc === DEBIT_RETURN_MEMO_HINT ? slot.desc : (DOC_HINTS[slot.docType] ?? slot.desc),
    required: row?.required ?? false,
    file: slot.file,
    syncing: !!slot.syncing,
    syncError: slot.syncError,
    quality: slot.file ? (slot.poor ? "bad" : "good") : null,
    digital: row?.digital ?? false,
    custom: false,
    step: stepOf(slot.docType),
    // The proof of debt is the case's, not one notice's.
    record: slot.docType === "supporting" ? undefined : recordOf(draft, slot.key),
  };
}

function fromCustomRow(
  draft: Pick<FilingDraft, "intake">,
  row: CaseDocument,
  sourceGroup: string,
): ChecklistItem | null {
  const target = targetForRow(draft.intake, row);
  if (!target) return null;
  return {
    id: row.id,
    target,
    rowId: row.id,
    sourceGroup,
    name: row.name,
    shortName: row.name,
    required: false,
    file: row.file,
    syncing: !!row.syncing,
    syncError: row.syncError,
    quality: row.quality,
    digital: row.digital,
    custom: true,
  };
}

/**
 * Every document the filing lists, in the list's own groups and order: fixed rows, then
 * that group's other documents.
 */
export function documentChecklist(
  draft: Pick<FilingDraft, "intake" | "documents">,
): ChecklistGroup[] {
  let complainant = 0;
  const groups: ChecklistGroup[] = draft.documents.map((g) => {
    const items: ChecklistItem[] = [];
    for (const row of g.docs) {
      if (row.custom) {
        const item = fromCustomRow(draft, row, g.id);
        if (item) items.push(item);
        continue;
      }
      const slot = row.intakeKey ? resolveIntakeSlot(draft.intake, row.intakeKey) : undefined;
      if (slot) items.push(fromSlot(draft, slot, row, g.id));
    }
    return g.id === "case"
      ? { id: g.id, kind: "case", items }
      : { id: g.id, kind: "complainant", record: complainant++, items };
  });
  /*
   * A party's "other document" slot was offered by the old intake screen only. One still
   * holding a file is saved on the case, so it is listed at the end of its complainant's
   * group rather than hidden; an empty one is not asked for any more.
   */
  draft.intake.parties.forEach((party, i) => {
    const legacy = party.slots.filter((s) => s.docType === "other" && s.file);
    if (!legacy.length) return;
    const home =
      groups.find((g) => g.kind === "complainant" && g.record === i) ?? groups[groups.length - 1];
    home?.items.push(...legacy.map((s) => fromSlot(draft, s, undefined, home.id)));
  });
  numberForPrint(groups);
  return groups;
}

/**
 * The court's list numbers one line per document actually attached, in this order (PRD
 * §16.4 3.2), so the Documents step and the printed list read the same number.
 */
function numberForPrint(groups: ChecklistGroup[]): void {
  let n = 0;
  for (const item of groups.flatMap((g) => g.items)) {
    if (item.file) item.printNumber = ++n;
  }
}

/** One section's documents for the record on screen, in the list's order. */
export function sectionDocuments(
  groups: ChecklistGroup[],
  step: StepId,
  record?: number,
): ChecklistItem[] {
  return groups
    .flatMap((g) => g.items)
    .filter(
      (x) =>
        x.step === step && (record === undefined || x.record === undefined || x.record === record),
    );
}

/** One record's documents within a section; `record` is absent for the case's own. */
export type SectionRecord = { record?: number; items: ChecklistItem[] };

/**
 * Every document of a section, across all its records: record by record in order, then
 * those that belong to the whole case (the proof of debt), each in the list's order.
 */
export function sectionRecords(groups: ChecklistGroup[], step: StepId): SectionRecord[] {
  const byRecord = new Map<number | undefined, ChecklistItem[]>();
  for (const item of groups.flatMap((g) => g.items)) {
    if (item.step !== step) continue;
    const list = byRecord.get(item.record) ?? [];
    list.push(item);
    byRecord.set(item.record, list);
  }
  return [...byRecord.entries()]
    .sort(([a], [b]) => (a ?? Infinity) - (b ?? Infinity))
    .map(([record, items]) => (record === undefined ? { items } : { record, items }));
}

/** The one count the step shows: required documents in place, of those required. */
export function checklistProgress(draft: Pick<FilingDraft, "documents">): {
  done: number;
  total: number;
} {
  const { done, total } = documentsProgress(draft.documents);
  return { done, total };
}

/** Required documents still missing, by name, in print order. */
export function missingDocuments(groups: ChecklistGroup[]): ChecklistItem[] {
  return groups.flatMap((g) => g.items).filter((x) => x.required && !x.file);
}
