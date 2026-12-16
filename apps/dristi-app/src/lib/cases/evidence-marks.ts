/**
 * The exhibit numbers marked on a case in this visit, like every demo step
 * (`demo-session.ts`): one store for the case, read by the Documents tab and the
 * case file alike, so a paper shows one number (view-case DOC-18, case-file CFL-31).
 * Each number is stored as given, in the state's own format (evidence-marking.md §6);
 * which series and number a document takes is `case-file-format.ts`'s.
 */

import { readSessionValue, writeSessionValue } from "./demo-session";

/** Document id → exhibit number, for one case. */
export type EvidenceMarks = Record<string, string>;

export function evidenceMarksKey(caseId: string): string {
  return `dristi-demo-evidence-marks:${caseId}`;
}

export function parseEvidenceMarks(raw: string | null): EvidenceMarks {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" ? (value as EvidenceMarks) : {};
  } catch {
    return {};
  }
}

/** Mark it; a document is marked once. */
export function markEvidence(caseId: string, documentId: string, number: string): void {
  const key = evidenceMarksKey(caseId);
  const marks = parseEvidenceMarks(readSessionValue(key));
  if (marks[documentId]) return;
  writeSessionValue(key, JSON.stringify({ ...marks, [documentId]: number }));
}
