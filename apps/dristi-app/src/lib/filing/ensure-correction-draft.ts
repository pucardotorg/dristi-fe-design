"use client";

/**
 * A browser filing draft for a returned case, hydrated from the backend, so the existing
 * correction screen (which reads/writes a draft) can run against a real case. The draft is
 * the filing form's working copy in every build; here it is seeded from the backend case
 * rather than from a sandbox fixture. Reopening reuses the existing draft so in-progress
 * edits are not thrown away.
 */

import { AUTH_SOURCE, DATA_SOURCE } from "@/lib/data/source";

import { createBlankDraft } from "./blank";
import {
  CORRECTION_HYDRATION_VERSION,
  correctionDraftId,
  hydrateCorrectionDraft,
  linkSourceDocuments,
  recordCorrectionBaselines,
} from "./correction-draft";
import { linkDocumentSlots } from "./correction-documents";
import { caseFilingSource, getCaseFilingRepository, getRepository } from "./data";
import { isCaseNotYetSaved } from "./data/cases-api";
import type { Corrections } from "./data/repository";
import type { FilingDraft, UserProfile } from "./types";

/**
 * Ensure the correction draft exists (hydrated from the backend case), and return it with the
 * value each of this round's flagged fields had when first seen recorded on it, so that a
 * reload does not read a corrected value back as the one scrutiny saw.
 */
export async function ensureCorrectionDraft(
  caseId: string,
  profile: UserProfile | null,
  corrections: Corrections,
): Promise<FilingDraft> {
  const draftId = correctionDraftId(caseId);
  const repo = getRepository();
  const cases = getCaseFilingRepository();
  const existing = await repo.getDraft(draftId);

  // A draft built by an older hydration lacks something the screen now reads (the parties on
  // their own, the case's documents on their slots, the witnesses), so it is rebuilt from the
  // case. A draft from a previous send-back round is also rebuilt so each round starts from
  // fresh backend values and cleared replacement state. Nothing is lost: what a correction
  // changes is written to the case as it is made.
  const existingRound = existing?.correctionRound ?? null;
  const currentRound = corrections.round ?? null;
  let draft: FilingDraft;
  if (
    existing?.correctionHydration === CORRECTION_HYDRATION_VERSION &&
    existingRound === currentRound
  ) {
    // The stored draft has its document slots emptied (withoutCaseDocuments strips
    // caseDocumentId on save), so re-link them from the case's documents. Without this,
    // a document flag cannot find its slot after a reload and the defect disappears.
    const [read, documents] = await Promise.all([
      cases.getCase(caseId).catch(() => null),
      cases.listDocuments(caseId).catch(() => []),
    ]);
    if (read) linkSourceDocuments(read, existing);
    linkDocumentSlots(documents, existing);
    // Spread to a new object so the reference-equality check at line 92 always triggers
    // putDraft: FilingProvider reads from IDB independently of this in-memory draft, and
    // the mutations above do not update IDB on their own.
    draft = { ...existing };
  } else {
    // Not best-effort: a flagged document is found through this list, and a screen that quietly
    // lost it would be one the filer can never finish.
    //
    // Exception: sandbox demo cases (c-sainaba, c-geeta, …) were never filed through the full
    // flow, so they have no SandboxCase and getCase throws. The sandbox's getCorrections returns
    // ref:"" for every flag, making all defects explain-only — no form-field value is read from
    // the draft — so a blank draft is sufficient there.
    let read, documents;
    try {
      [read, documents] = await Promise.all([cases.getCase(caseId), cases.listDocuments(caseId)]);
    } catch (error) {
      // Only the sandbox's demo cases have no case behind them. Anywhere else a failed read
      // is a real failure the screen must show, never a blank draft the filer could submit.
      const demoCase = caseFilingSource(DATA_SOURCE, AUTH_SOURCE) === "sandbox";
      if (!(demoCase && isCaseNotYetSaved(error))) throw error;
      const base: FilingDraft = {
        ...createBlankDraft(draftId, profile),
        caseId,
        correctionHydration: CORRECTION_HYDRATION_VERSION,
      };
      const recorded = recordCorrectionBaselines(corrections, base);
      await repo.putDraft(recorded);
      return recorded;
    }
    const base: FilingDraft = { ...createBlankDraft(draftId, profile), caseId };
    draft = hydrateCorrectionDraft(read, base, profile, documents);
  }

  const recorded = recordCorrectionBaselines(corrections, draft);
  // Stamp the round so a future load detects when scrutiny sent the case back again.
  const withRound: FilingDraft =
    recorded.correctionRound !== currentRound
      ? { ...recorded, correctionRound: currentRound }
      : recorded;
  if (withRound !== existing) await repo.putDraft(withRound);
  return withRound;
}
