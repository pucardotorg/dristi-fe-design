/**
 * Open a draft this browser has no copy of, from its backend case: on another device, or
 * after site data was cleared. The cases list comes from the backend, so any row on it
 * must open here too.
 *
 * The working copy starts blank under the case's id; the draft then reads the whole case
 * back as it opens (`useCaseCatchUp`). What the backend does not keep, such as signing,
 * starts empty.
 */

import { isApiError } from "@/lib/api";
import { isNotIntegratedError } from "@/lib/data/source";

import { createBlankDraft } from "./blank";
import { getCaseFilingRepository, getRepository } from "./data";
import type { FilingDraft } from "./types";

/**
 * A new working copy for `caseId`, saved in this browser, or `null` when there is no such
 * case for this person (never created, someone else's, or the list is not connected).
 */
export async function draftFromCase(caseId: string): Promise<FilingDraft | null> {
  try {
    await getCaseFilingRepository().getCase(caseId);
  } catch (error) {
    if (isNotIntegratedError(error)) return null;
    if (isApiError(error) && (error.status === 404 || error.status === 403)) return null;
    throw error;
  }
  const draft = createBlankDraft(caseId);
  draft.caseId = caseId;
  await getRepository().putDraft(draft);
  return draft;
}
