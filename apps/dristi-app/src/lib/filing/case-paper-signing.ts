/**
 * Signing a case filing on paper, end to end, as the calls the screens make (dristi-be
 * `physical_sign`, efiling SIG-04, SIG-05, SIG-10):
 *
 *   - `lockForPaperSigning`, on "Continue to upload": locks the case for signing as
 *     `lockForSigning` does, then switches the round to paper.
 *   - `uploadPaperCopy`, when the signed copy is chosen: the backend stores it and texts
 *     every signatory a link and a code. A new copy starts every confirmation over.
 *   - `resendPaperLink`, from a signatory's row: their link and a new code again.
 *
 * Each signatory confirms on their own phone, from the link. The last confirmation marks
 * every signatory signed and moves the case on to payment; the Sign step sees it when it
 * reads the package again (`paperProgress`).
 */

import { getCaseFilingRepository } from "./data";
import type { CaseFilingRepository } from "./data/repository";
import { lockForSigning, type SigningCases } from "./case-esign";
import { signsOnPaper } from "./signing-package";
import type { PaperFallback, SigningPackage } from "./types";

/** The case-filing calls locking a case for paper signing makes. */
export type PaperSigningCases = SigningCases & Pick<CaseFilingRepository, "switchToPaperSigning">;

/**
 * Lock the case for signing, on paper. A round already on paper is left as it is; a
 * digital one is switched, which the backend refuses once anyone has e-signed (the host
 * returns such a case to draft first).
 */
export async function lockForPaperSigning(
  caseId: string,
  { cases = getCaseFilingRepository() }: { cases?: PaperSigningCases } = {},
): Promise<SigningPackage> {
  const pkg = await lockForSigning(caseId, { cases });
  if (signsOnPaper(pkg)) return pkg;
  await cases.switchToPaperSigning(caseId);
  return (await cases.getSigningPackage(caseId)) ?? pkg;
}

/** Upload the copy everyone signed by hand, with what stopped e-signing. */
export function uploadPaperCopy(
  caseId: string,
  file: File,
  fallback: PaperFallback | null,
): Promise<SigningPackage> {
  return getCaseFilingRepository().uploadPaperSignedCopy(
    caseId,
    file,
    file.name,
    fallback?.reason ?? "other",
    fallback?.note,
  );
}

/** Text one signatory their link and a new code again. */
export function resendPaperLink(caseId: string, caseParticipantId: string): Promise<void> {
  return getCaseFilingRepository().resendPaperConfirmation(caseId, caseParticipantId);
}

/**
 * Sandbox only: confirm for a signatory, as their link would. The sandbox's link token is
 * the participant id, and any 6 digits confirm.
 */
export function confirmPaperAsSandbox(caseId: string, caseParticipantId: string): Promise<void> {
  return getCaseFilingRepository().confirmPaperSignature(caseId, caseParticipantId, "000000");
}

/** Where the confirmations of a copy signed on paper stand. */
export type PaperProgress = {
  /** A signed copy is on the case. */
  uploaded: boolean;
  confirmed: number;
  total: number;
  /** Everyone has confirmed: the backend has marked them all signed. */
  complete: boolean;
};

export function paperProgress(pkg: SigningPackage | null | undefined): PaperProgress {
  const rows = pkg?.signatories ?? [];
  const confirmed = rows.filter((s) => s.confirmed === true).length;
  return {
    uploaded: !!pkg?.paperUpload,
    confirmed,
    total: rows.length,
    complete: !!pkg?.paperUpload && rows.length > 0 && confirmed === rows.length,
  };
}

/** The backend takes the signed copy as a PDF only. */
export function isPdfFile(file: Pick<File, "name" | "type">): boolean {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}
