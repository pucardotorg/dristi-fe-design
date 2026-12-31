/**
 * Saving the complaint PDF the backend makes for a case, as a file.
 *
 * The Preview and Sign pages draw the PDF's pages themselves, so the browser cannot print
 * the document alone: printing the page brings the rail and the rest of the screen with
 * it. Saving the backend's own file gives exactly the document (a draft's preview, the copy
 * being signed with its signatures so far, or the filed one), which the person can then
 * print. It is fetched on each click, so it works where no PDF is on screen (the paper
 * window, the filed record).
 */

import { saveBlob } from "@/lib/save-blob";

import { getCaseFilingRepository } from "./data";
import type { CaseFilingRepository } from "./data/repository";

/** The name the file is saved under; the backend names its PDF the same way. */
export function complaintPdfFileName(caseId: string): string {
  return `complaint-${caseId}.pdf`;
}

export type DownloadComplaintPdfDeps = {
  repo?: Pick<CaseFilingRepository, "getComplaintPdf">;
  save?: (blob: Blob, fileName: string) => void;
};

/** Fetch the case's complaint PDF and save it. Rejects with the repository's error. */
export async function downloadComplaintPdf(
  caseId: string,
  { repo = getCaseFilingRepository(), save = saveBlob }: DownloadComplaintPdfDeps = {},
): Promise<void> {
  const pdf = await repo.getComplaintPdf(caseId);
  save(pdf, complaintPdfFileName(caseId));
}
