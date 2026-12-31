/**
 * Assemble the inputs the existing correction screen needs from the backend, so it can run
 * against a real case instead of the sandbox tasks store.
 *
 * The screen reads a fully-populated filing *draft* (by `DefectTarget`) and a list of FE
 * `Defect`s. Here we (1) hydrate a draft with the case's values at the flagged sections, and
 * the case's documents on their slots, and (2) turn the backend corrections into the
 * `Defect[]` the screen reads — field flags the form can render, with their filed value as the
 * baseline, and document flags pointing at the slot that holds the document. Fields the form
 * has no control for are left out. Pure, so it is tested without the screen.
 */

import type { Defect, DefectTarget, DocTarget } from "@/lib/tasks/types";

import { syncIntakeCounts } from "./blank";
import { chequesFromCase, jurisdictionFromCase, noticesFromCase } from "./case-details-read";
import { accusedFromCase, complainantsFromCase, witnessesFromCase } from "./case-read";
import { linkDocumentSlots, slotForFlaggedDocument } from "./correction-documents";
import {
  accusedRowForOrdinal,
  explainOnlyTargetForRef,
  fieldTargetForRef,
} from "./correction-targets";
import type { CaseDocumentRead, CaseRead } from "./data/cases-api";
import type { CorrectionDefect, Corrections } from "./data/repository";
import { caseDocumentRefId } from "./files";
import { chequeSourceSlot, noticeSourceSlot } from "./selectors";
import { readTarget } from "./targets";
import type { FilingDraft, UserProfile } from "./types";

const CORRECTION_DRAFT_PREFIX = "corr-";

/**
 * Which version of `hydrateCorrectionDraft` built a draft (`FilingDraft.correctionHydration`).
 * Raise it when hydration starts to fill something the screen reads, and every draft built
 * before is rebuilt from the case the next time it is opened.
 *   2 — the parties come from the case alone;  3 — the case's documents on their slots, witnesses.
 */
export const CORRECTION_HYDRATION_VERSION = 3;

/** The browser draft id a correction uses for a case — stable, so reopening reuses it. */
export function correctionDraftId(caseId: string): string {
  return `${CORRECTION_DRAFT_PREFIX}${caseId}`;
}

/**
 * Whether a draft is a correction's working copy of a case. A correction changes the case only
 * through its own writes — it replaces a flagged document, never deletes and re-adds it — so the
 * filing code that would delete or upload a document on a file change checks this first.
 */
export function isCorrectionDraft(draft: Pick<FilingDraft, "id">): boolean {
  return draft.id.startsWith(CORRECTION_DRAFT_PREFIX);
}

/**
 * Put the backend case's filed values on a draft, at the sections a scrutiny flag can point
 * at: cheques (with their return memos), demand notices, jurisdiction, and the complainants.
 * The rest of the draft stays as it was — the correction screen only reads the flagged parts.
 */
export function hydrateCorrectionDraft(
  read: CaseRead,
  draft: FilingDraft,
  profile: UserProfile | null,
  documents: CaseDocumentRead[] = [],
): FilingDraft {
  const next: FilingDraft = {
    ...draft,
    cheques: chequesFromCase(read, draft.cheques),
    notices: noticesFromCase(read, draft.notices),
    // The parties are the case's alone. Merged against the blank draft's starter row (as the
    // filing step does for typing not yet saved), that untouched row stayed first and pushed
    // the real party to index 1 — so a correction aimed at complainant 0 (`LIT-5[0]`) read
    // the blank row: an empty field, beside a stray "Complainant 1" tab.
    complainants: orStarter(complainantsFromCase(read, [], profile).parties, draft.complainants),
    accused: orStarter(accusedFromCase(read, []).parties, draft.accused),
    witnesses: orStarter(witnessesFromCase(read, []).parties, draft.witnesses),
    correctionHydration: CORRECTION_HYDRATION_VERSION,
  };
  jurisdictionFromCase(read, next);
  // Grow the upload groups to match the cheques and notices just added, then point each
  // source slot at the scan the case already holds.
  syncIntakeCounts(next);
  linkSourceDocuments(read, next);
  linkDocumentSlots(documents, next);
  return next;
}

/** The case's parties, or the draft's own starter row when the case has none (the form needs one). */
function orStarter<T>(fromCase: T[], starter: T[]): T[] {
  return fromCase.length > 0 ? fromCase : starter;
}

/**
 * Point each cheque/return-memo/notice source slot at the scan its evidence row already
 * links on the case. The correction screen mounts the real e-filing sections, whose
 * autosave reads the linked scan from the slot: without this it reads `null` and a save
 * would try to un-link the document — a change outside the flagged scope the backend
 * refuses (E07029). With the real id in place the autosave sees no change and stays quiet.
 */
export function linkSourceDocuments(read: CaseRead, draft: FilingDraft): void {
  const docOf = (evidenceId: string | undefined): string | undefined =>
    evidenceId
      ? (read.evidence.find((e) => e.case_evidence_id === evidenceId)?.case_document_id ??
        undefined)
      : undefined;

  draft.cheques.forEach((cheque, index) => {
    const frontDoc = docOf(cheque.chequeEvidenceId);
    const front = chequeSourceSlot(draft, index, "cheque-front");
    if (front && frontDoc) front.caseDocumentId = frontDoc;

    const memoDoc = docOf(cheque.returnMemoEvidenceId);
    const memo = chequeSourceSlot(draft, index, "return-memo");
    if (memo && memoDoc) memo.caseDocumentId = memoDoc;
  });

  draft.notices.forEach((notice, index) => {
    const noticeDoc = docOf(notice.noticeEvidenceId);
    const slot = noticeSourceSlot(draft, index, "demand-notice");
    if (slot && noticeDoc) slot.caseDocumentId = noticeDoc;
  });
}

/**
 * The target a field flag points at on this draft. A flag the form has no control to correct
 * still gets one — an explain-only target, whose card can only keep the filed value with a reason
 * — so the round can be completed; without a card it never could be (`E09022`). The exception is
 * a flag the backend marked itself (a date down the chain): it counts that answered once its
 * source is, so the filer is never asked about it, and neither is it shown.
 */
function fieldDefectTarget(item: CorrectionDefect, draft: FilingDraft): DefectTarget | null {
  const explainOnly = () =>
    item.autoMarked ? null : explainOnlyTargetForRef(item.ref, item.label, item.section);
  const target = fieldTargetForRef(item.ref, item.label, item.section);
  if (!target) return explainOnly();
  // A power of attorney answered Yes needs a holder's details and two documents, which the
  // correction screen cannot collect yet, so the answer can only be kept as filed.
  if (target.kind === "field" && target.step === "complainant" && target.field === "poa") {
    target.keepOnly = true;
  }
  // Auto-marked chain flags (dates that follow a flagged source date) are answered
  // automatically once their source is — the filer is never asked about them directly.
  if (item.autoMarked) return null;
  if (target.kind === "field" && target.step === "accused") {
    // The flag's index counts accused people; the form's rows are accused parties.
    const row = accusedRowForOrdinal(draft, target.instance ?? 0);
    // A person summoned for a company has no plain name of their own to correct.
    if (row === undefined) return explainOnly();
    target.instance = row;
  }
  return target;
}

/** Every flag the screen turns into a card, fields and documents alike. */
function flagsOf(corrections: Corrections): CorrectionDefect[] {
  return [...corrections.flags, ...corrections.documentIssues];
}

/**
 * Remember the value each flagged field has *now*, for the flags the draft has not yet recorded.
 *
 * A field counts as corrected once it differs from the value scrutiny saw, and the draft holds the
 * corrected value as soon as it is typed — so read back after a reload the corrected value *is*
 * the one that was seen, every correction looks undone, and the only ways out are to edit again
 * or to "keep as filed", which would pass the corrected value off as the filed one. Recording the
 * value the first time a flag is seen, in the draft that is kept, is what a reload reads instead.
 *
 * A flag the case already shows as corrected when it is first seen (a draft rebuilt mid-round)
 * has no original left to record. It is recorded as empty, which reads as changed — right for a
 * field that was corrected — and the screen offers no Undo for it, since Undo would write the
 * unknown original back. Returns the same draft when nothing is new.
 */
export function recordCorrectionBaselines(
  corrections: Corrections,
  draft: FilingDraft,
): FilingDraft {
  const known = draft.correctionBaseline ?? {};
  const added: Record<string, string> = {};
  for (const item of flagsOf(corrections)) {
    if (item.kind !== "field" || item.id in known) continue;
    const target = fieldDefectTarget(item, draft);
    // Nothing of an explain-only flag can change, so it has no value to remember.
    if (!target || (target.kind === "field" && target.explainOnly)) continue;
    const current = readTarget(draft, target);
    if (current === undefined) continue;
    added[item.id] = item.answerKind === "CORRECTED" ? "" : current;
  }
  return Object.keys(added).length > 0
    ? { ...draft, correctionBaseline: { ...known, ...added } }
    : draft;
}

/**
 * What the backend already holds as answered, so the screen can show it as answered after a
 * reload: the reason sent with each flag kept as filed (by defect number), and the value each
 * corrected flag stands at — the screen records both as already sent, so neither is sent again.
 */
export function answeredCorrections(
  defects: Defect[],
  byN: Map<number, CorrectionDefect>,
  draft: FilingDraft,
): { keptReasons: Map<number, string>; correctedValues: Map<number, string> } {
  const keptReasons = new Map<number, string>();
  const correctedValues = new Map<number, string>();
  for (const defect of defects) {
    const flag = byN.get(defect.n);
    if (!flag || defect.target.kind !== "field") continue;
    if (flag.answerKind === "EXPLAINED") keptReasons.set(defect.n, flag.answer ?? "");
    if (flag.answerKind === "CORRECTED") {
      const value = readTarget(draft, defect.target);
      if (value !== undefined) correctedValues.set(defect.n, value);
    }
  }
  return { keptReasons, correctedValues };
}

/**
 * The backend corrections as the correction screen's `Defect[]`: each field flag the form can
 * render, with the filed value as the baseline the screen measures a change against (the one
 * recorded when the flag was first seen, else what the draft holds), and each document flag,
 * pointing at the slot that holds the document. Fields with no form control are left out.
 *
 * A flag the filer already answered by keeping the value as filed comes back as kept, with the
 * reason they gave, so a reload does not reopen it.
 *
 * `byN` maps each defect's number back to its backend flag (ref + flag id), so a commit can
 * route the edit or the keep to the right backend call.
 *
 * `labels` lets the caller put the form's own words on a field in place of the backend's: a
 * `label` for the field (so a correction reads "Date of delivery", as the form does, not the
 * officer's "Delivery of demand notice") and a `section` for where it sits ("Cheque 1", not the
 * backend's "CHQ"). Each returns `undefined` to keep what the backend sent.
 */
export function buildCorrectionDefects(
  corrections: Corrections,
  draft: FilingDraft,
  labels?: {
    label?: (target: DefectTarget) => string | undefined;
    section?: (target: DefectTarget) => string | undefined;
  },
): { defects: Defect[]; byN: Map<number, CorrectionDefect>; autoUnlocked: Set<string> } {
  const defects: Defect[] = [];
  const byN = new Map<number, CorrectionDefect>();
  // Auto-marked chain dates have no correction card but the backend opened them for editing
  // so the advocate can fix ordering violations when the source date changes (spec 0024 §3.3,
  // REF-03). Collect their form keys so the correction posture unlocks them.
  const autoUnlocked = new Set<string>();
  for (const item of flagsOf(corrections)) {
    if (item.kind === "document") {
      // The flag names the document; the slot that holds it is where it is replaced. One the
      // form has no slot for (a custom "other" document) is left out, as an unmapped field is.
      const slot = slotForFlaggedDocument(draft, item.ref, item.answerDocumentId);
      if (!slot) continue;
      const target: DocTarget = {
        kind: "doc",
        step: "upload",
        slotKey: slot.key,
        label: item.label || slot.label,
        sectionLabel: "Documents",
      };
      const n = defects.length + 1;
      defects.push({
        n,
        target,
        // What was wrong with the scan, then the officer's words — the whole instruction.
        note: [item.reason, item.note].filter(Boolean).join(" — "),
        // The file scrutiny saw, as the slot named it — not whatever the slot holds now, so
        // the screen still knows it was replaced after a reload.
        valueAtReturn: caseDocumentRefId(item.ref),
      });
      byN.set(n, item);
      continue;
    }
    if (item.kind !== "field") continue;
    if (item.autoMarked) {
      const target = fieldTargetForRef(item.ref, item.label, item.section);
      if (target && target.kind === "field") {
        autoUnlocked.add(`${target.step}:${target.instance ?? 0}:${target.field}`);
      }
    }
    const target = fieldDefectTarget(item, draft);
    if (!target) continue;
    const betterLabel = labels?.label?.(target);
    if (betterLabel && target.kind === "field") target.label = betterLabel;
    const betterSection = labels?.section?.(target);
    if (betterSection && target.kind === "field") target.sectionLabel = betterSection;
    const n = defects.length + 1;
    const valueAtReturn = draft.correctionBaseline?.[item.id] ?? readTarget(draft, target);
    const reason = (item.answer ?? "").trim();
    defects.push({
      n,
      target,
      note: item.note,
      valueAtReturn,
      ...(item.answerKind === "EXPLAINED"
        ? {
            resolution: {
              how: "kept" as const,
              value: (valueAtReturn ?? "").trim(),
              ...(reason ? { reason } : {}),
              at: "",
            },
          }
        : {}),
    });
    byN.set(n, item);
  }
  return { defects, byN, autoUnlocked };
}
