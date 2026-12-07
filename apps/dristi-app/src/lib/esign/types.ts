/**
 * E-signing (dristi-be specs 0015 and 0038): what the screens work with.
 *
 * Aadhaar e-sign through C-DAC is described below. A DSC signs differently: the backend's
 * request names the signing utility on the person's own computer, the browser posts to it
 * with `fetch` and gets a signature back, and hands that to the backend (`completeSigning`);
 * there is no page navigation and no landing route.
 *
 * The browser never talks to C-DAC through `fetch`. The backend prepares a signing request
 * (`startSigning`), the browser posts it to C-DAC as an ordinary form (a full page
 * navigation), C-DAC sends the result to the backend, and the backend sends the browser
 * back to this app's landing route with `?transaction_id=…&status=…`. The landing route
 * then asks the backend for the outcome (`getTransaction`): the query string is only a
 * hint, never the result.
 */

/** What is being signed. The backend checks the signer against it (`CASE_FILING`: spec 0015 §5). */
export type EsignEntityType = "CASE_FILING";

/** Where the signature goes, in PDF points from the page's bottom-left corner. */
export type SignPlaceholder = {
  /** 1-based page number. */
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  reason?: string;
  location?: string;
  signerName?: string;
};

/** A request to sign one stored PDF. */
export type StartSigningInput = {
  module: string;
  entityType: EsignEntityType;
  /** For `CASE_FILING`, the case id. */
  entityId: string;
  /** The stored PDF to sign. */
  fileId: string;
  placeholder: SignPlaceholder;
  /** The court, when known; the backend accepts none. */
  organizationId?: string | null;
  /** How to sign, as `listSigningMethods` names it (`cdac` for Aadhaar e-sign). */
  signingMethod?: string;
};

/**
 * A way to sign the backend offers (`GET /esign/methods`). Kept as the backend's own words,
 * so a method added there arrives without a change here: `cdac` is Aadhaar e-sign through
 * C-DAC; `dsc` (a Digital Signature Certificate) is expected next.
 */
export type SigningMethod = {
  method: string;
  /** How the backend learns the outcome: `CALLBACK` when the provider calls it back. */
  completion: string;
};

/** Aadhaar e-sign through C-DAC, as `listSigningMethods` names it. */
export const AADHAAR_SIGNING_METHOD = "cdac";

/** Signing with the person's own Digital Signature Certificate (spec 0038). */
export const DSC_SIGNING_METHOD = "dsc";

/**
 * How an attempt finishes (spec 0038 §6.1). `CALLBACK`: the browser posts the form to the
 * provider (C-DAC) and the provider calls the backend back. `CLIENT_SIGNATURE`: the browser
 * posts the fields to the signing utility on this computer, then hands the signature it
 * returns to the backend (`completeSigning`).
 */
export const CALLBACK_COMPLETION = "CALLBACK";
export const CLIENT_SIGNATURE_COMPLETION = "CLIENT_SIGNATURE";

/** The form the browser posts to the signing provider, exactly as the backend built it. */
export type SigningRequest = {
  transactionId: string;
  expiresAt: string;
  /** Where the browser goes: C-DAC, the sandbox's stand-in page, or the local DSC utility. */
  url: string;
  method: "POST" | "GET";
  /** Posted verbatim, one form field each. */
  fields: Record<string, string>;
  /** How the attempt finishes; a backend that does not say means `CALLBACK`. */
  completion?: string;
};

export type TransactionStatus = "PENDING" | "SIGNING" | "SUCCESS" | "FAILURE" | "EXPIRED";

/** One signing attempt, as the backend reports it. */
export type EsignTransaction = {
  transactionId: string;
  status: TransactionStatus;
  entityType: string;
  /** For `CASE_FILING`, the case id. */
  entityId: string;
  /** The PDF that was signed. */
  sourceFileId: string | null;
  /** The signed PDF, once `SUCCESS`. */
  signedFileId: string | null;
  failureCode: string | null;
  failureMessage: string | null;
};

/** The results the sandbox's stand-in provider page offers. A cancel on C-DAC's page comes
 *  back as a failure too (backend team, 2026-11-30). */
export type SandboxSigningOutcome = "success" | "failure" | "cancel";
