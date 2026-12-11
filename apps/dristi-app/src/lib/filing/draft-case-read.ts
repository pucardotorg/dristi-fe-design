/**
 * The whole draft caught up with its backend case, in one pass, as the draft opens.
 *
 * Every screen (the steps, the rail, the preview, signing) then starts from what the case
 * holds, not from whatever this browser last saw. Each part is merged by the rules its
 * step already follows (`case-read.ts`, `case-details-read.ts`, `intake-read.ts`): edits
 * not saved yet and rows never saved stay as typed, and what only this browser knows (an
 * OTP check, when a declaration was made) is carried over.
 *
 * Pure, so it is tested without rendering.
 */

import {
  accusedFromCase,
  advocatesFromCase,
  complainantsFromCase,
  witnessesFromCase,
} from "./case-read";
import {
  adrFromCase,
  affidavitFromCase,
  chequesFromCase,
  jurisdictionFromCase,
  noticesFromCase,
} from "./case-details-read";
import type { CaseDocumentRead, CaseRead } from "./data/cases-api";
import { documentsFromCase } from "./draft-documents";
import { intakeFromCase } from "./intake-read";
import type { Complainant, FilingDraft, StepId, UserProfile } from "./types";

export type CaseReadContext = {
  /** Who is signed in: decides which complainant is "you". `null` when unknown. */
  profile: UserProfile | null;
  /** The standard affidavit text for a draft, to tell it from the filer's own. */
  standardAffidavit: (draft: FilingDraft) => string;
  /** The case participant a complainant was saved as, for the advocates' clients. */
  participantIdOf: (complainant: Complainant) => string | undefined;
  /** The documents the checklist held when the read started (`IntakeReadOptions`). */
  heldAtRead?: ReadonlySet<string>;
  /**
   * Whether a step's part is caught up, asked with the draft as it is just before that part
   * is replaced; every step when unset. A step being edited is left out, since its fields
   * may hold typing not saved yet. The upload checklist is always caught up: its own rules
   * keep an upload still on its way.
   */
  sections?: (step: StepId, draft: FilingDraft) => boolean;
};

/** The steps with a part of the draft that the case replaces. */
export const CASE_SECTIONS: readonly StepId[] = [
  "complainant",
  "accused",
  "witnesses",
  "advocate",
  "cheque",
  "demand-notice",
  "jurisdiction",
  "adr-prayer",
  "affidavit",
];

/**
 * A step's part of the draft, as text, to tell whether it changed: what the catch-up
 * replaces for that step. `null` for a step with no such part.
 */
export function sectionOf(draft: FilingDraft, step: StepId): string | null {
  switch (step) {
    case "complainant":
      return JSON.stringify(draft.complainants);
    case "accused":
      return JSON.stringify(draft.accused);
    case "witnesses":
      return JSON.stringify(draft.witnesses);
    case "advocate":
      return JSON.stringify(draft.advocates);
    case "cheque":
      return JSON.stringify(draft.cheques);
    case "demand-notice":
      return JSON.stringify(draft.notices);
    case "jurisdiction":
      return JSON.stringify(draft.jurisdiction);
    case "adr-prayer":
      return JSON.stringify(draft.adr);
    case "affidavit":
      return JSON.stringify([draft.affidavit, draft.affidavitProvided ?? null]);
    default:
      return null;
  }
}

/** Put the case's copy of every part on `draft` (in place). */
export function applyCaseToDraft(
  draft: FilingDraft,
  read: CaseRead,
  documents: CaseDocumentRead[],
  context: CaseReadContext,
): void {
  const on = (step: StepId) => context.sections?.(step, draft) ?? true;
  // Complainants first: the advocates' clients are complainants.
  if (on("complainant")) {
    draft.complainants = complainantsFromCase(read, draft.complainants, context.profile).parties;
  }
  if (on("accused")) draft.accused = accusedFromCase(read, draft.accused).parties;
  if (on("witnesses")) draft.witnesses = witnessesFromCase(read, draft.witnesses).parties;
  if (on("advocate")) {
    draft.advocates = advocatesFromCase(
      read,
      draft.advocates,
      draft.complainants,
      context.participantIdOf,
    ).parties;
  }

  if (on("cheque")) draft.cheques = chequesFromCase(read, draft.cheques);
  if (on("demand-notice")) draft.notices = noticesFromCase(read, draft.notices);
  if (on("jurisdiction")) jurisdictionFromCase(read, draft);
  if (on("adr-prayer")) adrFromCase(read, draft);
  // Last of the form: the standard text is composed from the cheques and notices above.
  if (on("affidavit")) affidavitFromCase(read, draft, context.standardAffidavit(draft));

  draft.intake = intakeFromCase(read, documents, draft.intake, {
    heldAtRead: context.heldAtRead,
  });
  // After the checklist: a row for a slot reads its document from the slot.
  draft.documents = documentsFromCase(draft, documents, context.heldAtRead);
}
