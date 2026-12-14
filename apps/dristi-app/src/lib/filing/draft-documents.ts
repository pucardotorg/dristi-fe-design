/**
 * A draft's documents are the case's, not this browser's.
 *
 * Once a draft has a backend case, this browser keeps nothing about its documents: no
 * files, names, sizes or case document ids (`withoutCaseDocuments`, applied as the draft is
 * saved). The upload checklist and the list of documents keep only their places, and are
 * filled from the case every time the draft opens: the checklist by `intakeFromCase`, the
 * list's own rows and its "natively digital" answers by `documentsFromCase`.
 *
 * A draft with no case (a sandbox sample) has nowhere else to keep its documents, so it is
 * left as it is.
 *
 * Pure, so it is tested without rendering.
 */

import { isCorrectionDraft } from "./correction-draft";
import type { CaseDocumentRead } from "./data/cases-api";
import { caseFileRef } from "./intake-read";
import { intakeSlots, resolveIntakeSlot } from "./selectors";
import type { CaseDocument, DocumentGroup, FilingDraft, Intake, IntakeSlot } from "./types";

/** What only the case knows about a document, taken off a slot or a row. */
function emptied<T extends IntakeSlot | CaseDocument>(record: T): T {
  const copy = { ...record, file: null };
  delete copy.caseDocumentId;
  delete copy.syncing;
  delete copy.syncError;
  delete copy.linkedParticipantId;
  delete copy.linkedEvidenceId;
  return copy;
}

function emptiedSlot(slot: IntakeSlot): IntakeSlot {
  const copy = emptied(slot);
  delete copy.extract;
  delete copy.poor;
  return copy;
}

function emptiedIntake(intake: Intake): Intake {
  const groups = <G extends { slots: IntakeSlot[] }>(list: G[]) =>
    list.map((g) => ({ ...g, slots: g.slots.map(emptiedSlot) }));
  return {
    cheques: groups(intake.cheques),
    notices: groups(intake.notices),
    parties: groups(intake.parties),
    supporting: intake.supporting.map(emptiedSlot),
  };
}

/**
 * The draft as this browser keeps it. With a backend case: every slot and row emptied of its
 * document, and the list's own rows that are on the case dropped (the case brings them back).
 * An own row not on the case keeps its name, so a row typed but not uploaded stays.
 */
export function withoutCaseDocuments<
  T extends Pick<FilingDraft, "id" | "caseId" | "intake" | "documents">,
>(draft: T): T {
  // A correction draft's documents are re-linked from the case each time the draft opens
  // (ensureCorrectionDraft), but unlike the normal filing flow there is no CaseCatchUp to
  // restore them after the FilingProvider loads. Keep them so the form UI shows the filed
  // documents on each slot.
  if (!draft.caseId || isCorrectionDraft(draft)) return draft;
  const documents: DocumentGroup[] = draft.documents.map((group) => ({
    ...group,
    docs: group.docs
      .filter((doc) => !(doc.custom && doc.caseDocumentId))
      .map((doc) => ({
        ...emptied(doc),
        quality: null,
        digital: doc.custom ? doc.digital : false,
      })),
  }));
  return { ...draft, intake: emptiedIntake(draft.intake), documents };
}

/** A document no checklist slot is for: one the filer added on the list of documents. */
const OWN_ROW_TYPE = "OTHER_SUPPORTING_DOCUMENT";

/**
 * The list of documents caught up with the case (in place on `draft`, after its checklist):
 *
 *   - a row for a checklist slot takes its "natively digital" answer from the slot's
 *     document on the case;
 *   - the list's own rows are the case's "other supporting" documents: one this browser does
 *     not show yet is added under "Case details" (the case does not say which group it was
 *     in), named as the filer named it; a row whose document the case no longer has goes.
 *
 * `heldAtRead` is as for `intakeFromCase`: a row saved while the case was being read is kept.
 */
export function documentsFromCase(
  draft: Pick<FilingDraft, "intake" | "documents">,
  documents: CaseDocumentRead[],
  heldAtRead?: ReadonlySet<string>,
): DocumentGroup[] {
  const byId = new Map(documents.map((d) => [d.caseDocumentId, d]));
  const onSlots = new Set(intakeSlots(draft.intake).flatMap((s) => s.caseDocumentId ?? []));
  const gone = (doc: CaseDocument) =>
    !!doc.caseDocumentId &&
    !byId.has(doc.caseDocumentId) &&
    (!heldAtRead || heldAtRead.has(doc.caseDocumentId));

  const groups = draft.documents.map((group) => ({
    ...group,
    docs: group.docs
      .filter((doc) => !(doc.custom && gone(doc)))
      .map((doc) => {
        if (doc.custom || !doc.intakeKey) return doc;
        const slot = resolveIntakeSlot(draft.intake, doc.intakeKey);
        const onCase = slot?.caseDocumentId ? byId.get(slot.caseDocumentId) : undefined;
        return onCase ? { ...doc, digital: onCase.isDigital === true } : doc;
      }),
  }));

  const shown = new Set(groups.flatMap((g) => g.docs.flatMap((d) => d.caseDocumentId ?? [])));
  const added: CaseDocument[] = documents
    .filter(
      (d) =>
        d.documentType === OWN_ROW_TYPE &&
        !shown.has(d.caseDocumentId) &&
        !onSlots.has(d.caseDocumentId),
    )
    .map((d) => ({
      id: `doc-case-${d.caseDocumentId}`,
      name: d.displayName?.trim() || d.fileName,
      required: false,
      file: caseFileRef(d),
      caseDocumentId: d.caseDocumentId,
      quality: null,
      digital: d.isDigital === true,
      custom: true,
    }));
  if (added.length === 0) return groups;

  const caseGroup = groups.find((g) => g.id === "case");
  if (caseGroup) {
    caseGroup.docs = [...caseGroup.docs, ...added];
    return groups;
  }
  return [{ id: "case", title: "Case details", docs: added }, ...groups];
}
