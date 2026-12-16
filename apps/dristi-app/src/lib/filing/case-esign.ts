/**
 * E-signing a case filing, end to end, as the calls the screens make:
 *
 *   - `beginCaseEsign`, on "Aadhaar OTP" or "My DSC": reads the open signing package for
 *     the latest copy (`currentFileId`, which changes after every signature), picks the
 *     signed-in person's next box, and asks the backend to open a signing attempt by that
 *     method. For Aadhaar the screen then posts the returned form to C-DAC; for a DSC it
 *     goes on to `signCaseWithDsc`.
 *   - `finishCaseEsign`, on the landing route C-DAC's result returns to: waits for the
 *     attempt to settle, records the signature on the case, and says which draft to go
 *     back to.
 *   - `signCaseWithDsc`, on the same page: the DSC utility on this computer signs, the
 *     backend checks and stores the signature (`_complete`), and the signature is recorded
 *     on the case.
 *
 * The landing route is told only the transaction. The participant is found again the same
 * way it was chosen (`nextSignature`), and the draft by the case id the transaction names.
 */

import { isApiError } from "@/lib/api";
import { IS_SANDBOX } from "@/lib/data/source";
import { getRepository as getEsignRepository, type EsignRepository } from "@/lib/esign/data";
import {
  isSettled,
  MAX_POLLS,
  pollDelayMs,
  providerForm,
  type ProviderForm,
} from "@/lib/esign/esign-flow";
import {
  CLIENT_SIGNATURE_COMPLETION,
  type EsignTransaction,
  type SigningMethod,
  type SigningRequest,
} from "@/lib/esign/types";

import { getCaseFilingRepository, getRepository } from "./data";
import { outcomeOnArrival, type EsignOutcome } from "./esign-outcome";
import type { CaseFilingRepository, FilingRepository } from "./data/repository";
import {
  mySignatories,
  nextSignature,
  RETURN_TO_DRAFT_REASON,
  signingFailure,
  type SigningFailure,
} from "./signing-package";
import type { FilingDraft, SigningPackage, UserProfile } from "./types";
import type { ValidationError } from "./validation";

/** `module` the backend records the attempt under. */
export const ESIGN_MODULE = "esign";

/** "The case is not a draft in progress": it is frozen for signing already. */
const E_NOT_A_DRAFT = "E07004";

/** The case-filing calls getting a case to Sign and locking it there make. */
export type SigningCases = Pick<
  CaseFilingRepository,
  "getSigningPackage" | "validateCase" | "submitForSigning" | "prepareSigningPackage"
>;

/** Whether a case can go on to Sign, and if not, what the court still needs. */
export type SigningReadiness =
  { kind: "ready" } | { kind: "incomplete"; problems: ValidationError[] };

/**
 * The check before Sign opens, wherever the person asks for it ("Continue to sign" on
 * Preview, or Sign in the steps rail): the backend says whether the filing is complete.
 * Nothing is locked or created here. The case stays a draft until a way to sign is chosen
 * on Sign (`lockForSigning`), because the backend keeps a signing copy made from a draft
 * even after the draft is edited again.
 */
export async function readyForSigning(
  caseId: string,
  { cases = getCaseFilingRepository() }: { cases?: SigningCases } = {},
): Promise<SigningReadiness> {
  const { isValid, errors } = await cases.validateCase(caseId);
  return isValid ? { kind: "ready" } : { kind: "incomplete", problems: errors };
}

/**
 * Lock the case for signing and create the copy everyone signs, once a way to sign is
 * chosen ("Sign digitally", or the reason for uploading a scanned copy). A case with a copy
 * already is locked already and goes on as it is. Locking comes first: if creating the copy
 * fails, trying again finds the case locked (E07004, fine here) and only creates the copy,
 * whereas a copy made first and a lock then refused would leave a copy on a draft.
 */
export async function lockForSigning(
  caseId: string,
  { cases = getCaseFilingRepository() }: { cases?: SigningCases } = {},
): Promise<SigningPackage> {
  const open = await cases.getSigningPackage(caseId);
  if (open) return open;
  try {
    await cases.submitForSigning(caseId);
  } catch (error) {
    if (!(isApiError(error) && error.hasCode(E_NOT_A_DRAFT))) throw error;
  }
  return cases.prepareSigningPackage(caseId);
}

/** How taking a frozen case back to draft went. */
export type ReturnToDraftResult = "returned" | "someone-signing" | "session-ended" | "failed";

/**
 * Take a case frozen for signing back to draft, so it can be edited: signatures cleared,
 * the signing copy dropped. A case that is not frozen (never was, or another tab returned
 * it already: E07004) counts as returned. Refused while someone is mid-signature (E07039).
 * An ended sign-in is its own answer: the shell's dialog says it, so the screen need not.
 */
export async function returnCaseToDraft(
  caseId: string,
  cases: Pick<CaseFilingRepository, "returnToDraft"> = getCaseFilingRepository(),
): Promise<ReturnToDraftResult> {
  try {
    await cases.returnToDraft(caseId, RETURN_TO_DRAFT_REASON);
    return "returned";
  } catch (error) {
    if (isApiError(error) && error.hasCode(E_NOT_A_DRAFT)) return "returned";
    const failure = signingFailure(error);
    if (failure === "in-progress") return "someone-signing";
    if (failure === "session-ended") return "session-ended";
    return "failed";
  }
}

/** The ways to sign the backend offers right now (`GET /esign/methods`). */
export function listSigningMethods(signal?: AbortSignal): Promise<SigningMethod[]> {
  return getEsignRepository().listSigningMethods(signal);
}

/** A DSC attempt, opened: what `signCaseWithDsc` needs to finish it. */
export type DscAttempt = {
  caseId: string;
  /** The backend's fields for the DSC utility, and where it listens. */
  request: SigningRequest;
  /** Whose box the signature fills, recorded on the case once it is signed. */
  participantId: string;
};

export type EsignStart =
  | { kind: "redirect"; form: ProviderForm; transactionId: string; expiresAt: string }
  /** The signature is made on this computer, by the DSC utility (`signCaseWithDsc`). */
  | { kind: "client-signature"; attempt: DscAttempt }
  /** The case has no open signing package: it was returned to draft, or never prepared. */
  | { kind: "no-package" }
  /** The signed-in person signs as nobody on the package (an advocate, today). */
  | { kind: "not-a-signer" }
  /** Every box of theirs is already signed. */
  | { kind: "already-signed" }
  /** The backend's provider address could not be trusted with the form. */
  | { kind: "bad-provider" };

/**
 * Open a signing attempt for the signed-in person's next box on this case, by the given
 * method, named the way the backend's list of signing methods names it (`cdac`, `dsc`).
 * The backend's answer says how it finishes: a form for the provider's page, or fields
 * for the DSC utility on this computer.
 */
export async function beginCaseEsign(
  caseId: string,
  draft: FilingDraft,
  profile: UserProfile | null,
  signingMethod: string,
): Promise<EsignStart> {
  const pkg = await getCaseFilingRepository().getSigningPackage(caseId);
  if (!pkg) return { kind: "no-package" };
  const next = nextSignature(pkg, draft, profile);
  if (!next) {
    return mySignatories(pkg, draft, profile).length > 0
      ? { kind: "already-signed" }
      : { kind: "not-a-signer" };
  }
  const { placeholder, signatory } = next;
  const request = await getEsignRepository().startSigning({
    module: ESIGN_MODULE,
    entityType: "CASE_FILING",
    entityId: caseId,
    fileId: pkg.currentFileId,
    // The backend computed the box; it goes back unchanged, without the participant id
    // (the e-sign placeholder takes placement keys only).
    placeholder: {
      page: placeholder.page,
      x: placeholder.x,
      y: placeholder.y,
      width: placeholder.width,
      height: placeholder.height,
      reason: placeholder.reason,
      signerName: placeholder.signerName,
    },
    // The court's backend id is not known to the app yet; the backend accepts none.
    organizationId: null,
    signingMethod,
  });
  if (request.completion === CLIENT_SIGNATURE_COMPLETION) {
    return {
      kind: "client-signature",
      attempt: { caseId, request, participantId: signatory.caseParticipantId },
    };
  }
  const form = providerForm(request);
  return form
    ? { kind: "redirect", form, transactionId: request.transactionId, expiresAt: request.expiresAt }
    : { kind: "bad-provider" };
}

/**
 * Send an attempt that came back without a signature to C-DAC again, as the same
 * transaction (the backend's retry, 2026-12-02). `null` when the provider's address
 * cannot be trusted with the form.
 */
export async function retryCaseEsign(transactionId: string): Promise<ProviderForm | null> {
  return providerForm(await getEsignRepository().retrySigning(transactionId));
}

/**
 * Sandbox only: an attempt for a draft with no backend case (the sample drafts), so the
 * round trip through the stand-in C-DAC page, and every way back from it, can be tried on
 * any draft. The attempt names the draft itself; nothing is signed.
 */
export async function beginSandboxEsign(
  draftId: string,
): Promise<{ form: ProviderForm; transactionId: string; expiresAt: string } | null> {
  const request = await getEsignRepository().startSigning({
    module: ESIGN_MODULE,
    entityType: "CASE_FILING",
    entityId: draftId,
    fileId: "sandbox-sample-complaint",
    placeholder: { page: 1, x: 0, y: 0, width: 1, height: 1 },
    organizationId: null,
  });
  const form = providerForm(request);
  return form ? { form, transactionId: request.transactionId, expiresAt: request.expiresAt } : null;
}

/** Where an attempt remembered on the draft stands now, for Sign to say on arrival. */
export async function readEsignAttempt(
  transactionId: string,
  signal?: AbortSignal,
): Promise<EsignOutcome | "finish"> {
  const transaction = await getEsignRepository().getTransaction(transactionId, signal);
  return outcomeOnArrival(transaction.status);
}

/**
 * Finish a DSC attempt: the utility on this computer signs (it asks for the token's PIN),
 * the backend checks the signature against the document and stores the signed copy, and
 * the signature is recorded for the participant whose box it fills. Answers `false` when
 * the backend did not end the attempt signed. The utility's refusals reject with a
 * `DscAgentError`; the backend's with its `ApiError` (`signingFailure` reads them).
 */
export async function signCaseWithDsc(
  { caseId, request, participantId }: DscAttempt,
  {
    esign = getEsignRepository(),
    cases = getCaseFilingRepository(),
    signal,
  }: {
    esign?: Pick<EsignRepository, "signWithDscAgent" | "completeSigning">;
    cases?: Pick<CaseFilingRepository, "recordSignature">;
    signal?: AbortSignal;
  } = {},
): Promise<boolean> {
  const pkcs7 = await esign.signWithDscAgent(request, signal);
  const transaction = await esign.completeSigning(request.transactionId, pkcs7);
  if (transaction.status !== "SUCCESS" || !transaction.signedFileId) return false;
  await cases.recordSignature(caseId, participantId, transaction.signedFileId);
  return true;
}

export type EsignFinish =
  | {
      kind: "signed";
      draftId: string | null;
      /** The case signed, to open its Sign step when this browser holds no draft for it. */
      caseId?: string;
    }
  | {
      kind: "failed";
      draftId: string | null;
      /** The attempt failed at C-DAC, ran out of time, or could not be recorded on the case. */
      reason: "declined" | "expired" | "not-recorded";
      failure?: SigningFailure;
    }
  /** Still not settled after waiting: the person can look again later. */
  | { kind: "pending"; draftId: string | null };

/** The local draft for a case, if this browser holds one. `store` is for tests. */
export async function draftForCase(
  caseId: string,
  store: Pick<FilingRepository, "getDraft" | "listDrafts"> = getRepository(),
): Promise<FilingDraft | null> {
  if (!caseId) return null;
  // A backend draft is named by its case id, and that is the copy the Sign step opened,
  // whoever started it in this browser. The list below shows only drafts the signed-in
  // person started, so a co-complainant signing on the filer's browser is found here.
  const named = await store.getDraft(caseId);
  if (named && named.caseId === caseId) return named;
  const drafts = await store.listDrafts();
  // A draft with no backend case is named by its own id: only the sandbox's sample
  // attempts do that, so against the backend only a draft on that case matches.
  return (
    drafts.find((d) => d.caseId === caseId || (IS_SANDBOX && !d.caseId && d.id === caseId)) ?? null
  );
}

export function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

/** Ask for the attempt until it settles, or give up after `MAX_POLLS`. */
async function settledTransaction(
  transactionId: string,
  signal: AbortSignal,
): Promise<EsignTransaction> {
  const esign = getEsignRepository();
  let latest = await esign.getTransaction(transactionId, signal);
  for (let n = 0; !isSettled(latest.status) && n < MAX_POLLS; n += 1) {
    await wait(pollDelayMs(n), signal);
    latest = await esign.getTransaction(transactionId, signal);
  }
  return latest;
}

/**
 * Finish the attempt the browser came back from: wait for its outcome and, when it
 * succeeded, record the signature for the participant whose box was signed.
 */
export async function finishCaseEsign(
  transactionId: string,
  profile: UserProfile | null,
  signal: AbortSignal,
): Promise<EsignFinish> {
  const transaction = await settledTransaction(transactionId, signal);
  const caseId = transaction.entityId;
  const draft = await draftForCase(caseId);
  const draftId = draft?.id ?? null;

  if (transaction.status === "FAILURE") return { kind: "failed", draftId, reason: "declined" };
  if (transaction.status === "EXPIRED") return { kind: "failed", draftId, reason: "expired" };
  if (transaction.status !== "SUCCESS" || !transaction.signedFileId) {
    return { kind: "pending", draftId };
  }

  // No backend case to record on: only the sandbox opens such attempts, and the Sign step
  // marks the signature on the draft itself. Against the backend a signature counts only
  // once it is recorded on the case, below.
  if (IS_SANDBOX && draft && !draft.caseId) return { kind: "signed", draftId };

  const cases = getCaseFilingRepository();
  const pkg = await cases.getSigningPackage(caseId, signal);
  // Recorded already (the page was reloaded): the signed copy is the current one.
  if (pkg?.currentFileId === transaction.signedFileId) return { kind: "signed", draftId, caseId };
  const signer = pkg && draft ? (nextSignature(pkg, draft, profile)?.signatory ?? null) : null;
  // Without the draft, the only safe guess is a package with one signature left.
  const unsigned = pkg?.signatories.filter((s) => !s.hasSigned) ?? [];
  const participantId =
    signer?.caseParticipantId ?? (unsigned.length === 1 ? unsigned[0].caseParticipantId : null);
  if (!participantId) return { kind: "failed", draftId, reason: "not-recorded" };

  try {
    await cases.recordSignature(caseId, participantId, transaction.signedFileId);
  } catch (error) {
    return { kind: "failed", draftId, reason: "not-recorded", failure: signingFailure(error) };
  }
  return { kind: "signed", draftId, caseId };
}
