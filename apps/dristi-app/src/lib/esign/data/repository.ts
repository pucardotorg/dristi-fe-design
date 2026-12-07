/**
 * The esign contract: every read and write its screens may do.
 *
 * Two implementations answer it: the sandbox in the browser (`./indexeddb.ts`, design)
 * and the backend (`./http.ts`, engineering, filled in as endpoints arrive);
 * `./index.ts` picks one, and screens do not change.
 *
 * Shared by both teams and only grows: add methods (each with a one-line comment on what
 * it returns) and optional fields; never rename or remove one that `http.ts` already
 * implements (the type check fails if you do). No method takes the signed-in person's
 * id: the backend knows who is asking.
 */

import type {
  EsignTransaction,
  SandboxSigningOutcome,
  SigningMethod,
  SigningRequest,
  StartSigningInput,
} from "../types";

export interface EsignRepository {
  /** The ways to sign the backend offers right now (Aadhaar e-sign as `cdac`, …). */
  listSigningMethods(signal?: AbortSignal): Promise<SigningMethod[]>;

  /** Open a signing attempt; returns the form the browser posts to the provider. */
  startSigning(input: StartSigningInput): Promise<SigningRequest>;

  /**
   * Send an attempt that failed or was left unfinished back to the provider, as the same
   * transaction; returns the form the browser posts to the provider again. Refused once
   * the attempt has succeeded.
   */
  retrySigning(transactionId: string): Promise<SigningRequest>;

  /** One signing attempt and where it stands. */
  getTransaction(transactionId: string, signal?: AbortSignal): Promise<EsignTransaction>;

  /**
   * Have the DSC utility on this computer sign an attempt opened with `completion`
   * `CLIENT_SIGNATURE`; returns its detached signature (base64). Rejects with a
   * `DscAgentError` when the utility can't be reached or doesn't sign.
   */
  signWithDscAgent(request: SigningRequest, signal?: AbortSignal): Promise<string>;

  /**
   * Hand the DSC's signature to the backend, which checks it against the document and
   * stores the signed copy; returns the attempt, `SUCCESS` with its signed file.
   */
  completeSigning(transactionId: string, pkcs7: string): Promise<EsignTransaction>;

  /**
   * The sandbox's stand-in provider page reporting what the person chose, as C-DAC's
   * callback does for the backend. Sandbox-only: `http.ts` need not implement it.
   */
  settleSandboxTransaction(transactionId: string, outcome: SandboxSigningOutcome): Promise<void>;

  /**
   * Wipe the sandbox's data ("Reset sandbox data", shown only in the sandbox).
   * Sandbox-only: `http.ts` need not implement it.
   */
  clear(): Promise<void>;
}
