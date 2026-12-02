/**
 * What is left before the filing can be signed, by section in the filing's order — what
 * Preview lists at its top (owner, 2026-11-30 and 2026-12-03). Preview itself is never
 * blocked; only signing and paying wait for this list to be empty.
 *
 * Three kinds of thing: a section with required fields still empty, the required
 * documents not yet in place (by name), and the filer no longer being on the case
 * (`FIL-06`).
 */

import { documentChecklist, missingDocuments } from "./document-checklist";
import { documentsProgress, filerUnrelated, incompleteSections } from "./selectors";
import { WALK_ORDER } from "./steps";
import type { FilingDraft, StepId, UserProfile } from "./types";

export type LeftItem =
  | { kind: "fields"; step: StepId }
  | { kind: "documents"; step: "documents"; done: number; total: number; missing: string[] }
  | { kind: "filer"; step: StepId };

/** One section's entries, in the order the filing walks. */
export type LeftSection = { step: StepId; items: LeftItem[] };

export function whatsLeft(draft: FilingDraft, profile: UserProfile | null): LeftSection[] {
  const items: LeftItem[] = incompleteSections(draft).map((step): LeftItem => {
    if (step !== "documents") return { kind: "fields", step };
    const { done, total } = documentsProgress(draft.documents);
    const missing = missingDocuments(documentChecklist(draft)).map((x) => x.name);
    return { kind: "documents", step, done, total, missing };
  });
  if (filerUnrelated(draft, profile)) {
    // An advocate is put back on the Advocate step; a litigant on Complainant.
    items.push({ kind: "filer", step: profile?.role === "ADVOCATE" ? "advocate" : "complainant" });
  }
  const order = (step: StepId) => WALK_ORDER.indexOf(step);
  const steps = [...new Set(items.map((x) => x.step))].sort((a, b) => order(a) - order(b));
  return steps.map((step) => ({
    step,
    // The filer first: it is the reason the section is not done.
    items: items
      .filter((x) => x.step === step)
      .sort((a, b) => Number(b.kind === "filer") - Number(a.kind === "filer")),
  }));
}
