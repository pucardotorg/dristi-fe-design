/**
 * The Documents step as the filer sees it, and as the court's list prints it.
 *
 * The files stay where they always were — intake slots, and the list of documents' custom
 * rows (`case-documents.ts`) — so nothing is migrated. This only reads them back in the
 * court's print order (PRD §16.4 3.2: the screen order *is* the print order): cheques,
 * the demand notice and the debt, the complainants' documents, then other documents.
 *
 * Every way into a document (the step, a section's panel) acts on the same item, so a
 * file added beside the Cheque form is the one the step shows.
 */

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

export type ChecklistGroupId = "cheques" | "notices" | "complainants" | "other";

/** The order the court's list prints in. */
export const CHECKLIST_GROUPS: ChecklistGroupId[] = ["cheques", "notices", "complainants", "other"];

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

export type ChecklistGroup = { id: ChecklistGroupId; items: ChecklistItem[] };

/** Where a slot's document belongs: its group on the list, and the section it is about. */
function placeOf(docType: IntakeDocType): { group: ChecklistGroupId; step?: StepId } {
  switch (docType) {
    case "cheque-front":
    case "return-memo":
      return { group: "cheques", step: "cheque" };
    case "demand-notice":
    case "dispatch-proof":
    case "delivery-proof":
    case "notice-reply":
    case "supporting":
      return { group: "notices", step: "demand-notice" };
    case "id-proof":
    case "poa":
    case "poa-holder-id-proof":
      return { group: "complainants", step: "complainant" };
    case "vakalatnama":
      return { group: "complainants", step: "advocate" };
    default:
      return { group: "other" };
  }
}

/** The record (0-based) a slot belongs to: its group's place among its kind's groups. */
function recordOf(draft: Pick<FilingDraft, "intake">, key: string): number | undefined {
  for (const groups of [draft.intake.cheques, draft.intake.notices, draft.intake.parties]) {
    const i = groups.findIndex((g) => g.slots.some((s) => s.key === key));
    if (i !== -1) return i;
  }
  return undefined;
}

type Placed = { group: ChecklistGroupId; item: ChecklistItem };

function fromSlot(
  draft: Pick<FilingDraft, "intake">,
  slot: IntakeSlot,
  row?: CaseDocument,
  sourceGroup?: string,
): Placed {
  const { group, step } = placeOf(slot.docType);
  const item: ChecklistItem = {
    id: row?.id ?? slot.key,
    target: { kind: "slot", key: slot.key },
    rowId: row?.id,
    sourceGroup,
    name: row?.name ?? slot.label,
    hint: slot.desc,
    required: row?.required ?? false,
    file: slot.file,
    syncing: !!slot.syncing,
    syncError: slot.syncError,
    quality: slot.file ? (slot.poor ? "bad" : "good") : null,
    digital: row?.digital ?? false,
    custom: false,
    step,
    // The proof of debt is the case's, not one notice's.
    record: slot.docType === "supporting" ? undefined : recordOf(draft, slot.key),
  };
  return { group, item };
}

/** Every document the filing lists, grouped and ordered as the court's list prints them. */
export function documentChecklist(
  draft: Pick<FilingDraft, "intake" | "documents">,
): ChecklistGroup[] {
  const placed: Placed[] = [];
  const custom: Placed[] = [];
  for (const g of draft.documents) {
    for (const row of g.docs) {
      if (row.custom) {
        const target = targetForRow(draft.intake, row);
        if (!target) continue;
        custom.push({
          group: "other",
          item: {
            id: row.id,
            target,
            rowId: row.id,
            sourceGroup: g.id,
            name: row.name,
            required: false,
            file: row.file,
            syncing: !!row.syncing,
            syncError: row.syncError,
            quality: row.quality,
            digital: row.digital,
            custom: true,
          },
        });
        continue;
      }
      const slot = row.intakeKey ? resolveIntakeSlot(draft.intake, row.intakeKey) : undefined;
      if (slot) placed.push(fromSlot(draft, slot, row, g.id));
    }
  }
  /*
   * A party's "other document" slot was offered by the old intake screen only. One still
   * holding a file is saved on the case, so it is listed with the other documents rather
   * than hidden; an empty one is not asked for any more.
   */
  const legacy = draft.intake.parties
    .flatMap((g) => g.slots)
    .filter((s) => s.docType === "other" && s.file)
    .map((s) => fromSlot(draft, s));

  const all = [...placed, ...custom, ...legacy];
  return CHECKLIST_GROUPS.map((id) => ({
    id,
    items: all.filter((x) => x.group === id).map((x) => x.item),
  }));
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
