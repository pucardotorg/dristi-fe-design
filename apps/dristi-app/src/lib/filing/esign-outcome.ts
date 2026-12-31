/**
 * What the Sign step says about an Aadhaar e-sign attempt that did not end in a recorded
 * signature. C-DAC opens in the same tab, so every way back lands on Sign: the landing
 * route sends the result there (`?esign=…`), and an attempt the person walked away from is
 * found again from the draft (`sign.esignAttempt`). Either way the signing window opens on
 * the outcome, with the way forward, instead of a separate page with a Back link.
 */

import type { EsignFinish } from "./case-esign";
import type { EsignAttempt } from "./types";
import type { TransactionStatus } from "@/lib/esign/types";
import type { PaperFallbackReason } from "./types";

/**
 * - `unfinished`: the person left C-DAC's page before signing (Back, a closed page).
 * - `failed`: C-DAC reported a failure, including a cancel on its page: C-DAC sends no
 *   cancel code of its own, only "NA" (backend, 2026-12-11).
 * - `expired`: the attempt ran out of time.
 * - `pending`: C-DAC has not reported yet.
 * - `not-recorded`: signed at C-DAC, but the signature could not be added to the case.
 */
export type EsignOutcome = "unfinished" | "failed" | "expired" | "pending" | "not-recorded";

const OUTCOMES: readonly EsignOutcome[] = [
  "unfinished",
  "failed",
  "expired",
  "pending",
  "not-recorded",
];

/**
 * Whether "Try again" sends the same attempt back to C-DAC (the backend's `_retry`) rather
 * than starting a new one. Only an attempt C-DAC closed without a signature can be
 * retried. One left by the browser's Back stays PENDING, because C-DAC sends no callback,
 * so `_retry` refuses it; and a lapsed one is past its time limit (15 minutes by default,
 * configurable). Both start a new attempt (backend, 2026-12-11).
 */
export function retriesSameAttempt(outcome: EsignOutcome): boolean {
  return outcome === "failed";
}

/**
 * When Aadhaar e-sign can be started again after the person left C-DAC's page, or `null`
 * if it can be now. The attempt they left is still open, and the backend refuses a new one
 * for the same signer until the old one expires (backend, 2026-12-11). An attempt saved
 * without an expiry (before the draft kept it) gets no wait: the backend's answer decides.
 */
export function reopensAt(
  outcome: EsignOutcome,
  attempt: EsignAttempt | null | undefined,
  now: Date,
): Date | null {
  if (outcome !== "unfinished" || !attempt?.expiresAt) return null;
  const at = new Date(attempt.expiresAt);
  if (Number.isNaN(at.getTime())) return null;
  return at.getTime() > now.getTime() ? at : null;
}

/** The `?esign=` the landing route sends back to Sign, or `null` for anything else. */
export function parseEsignOutcome(value: string | null): EsignOutcome | "signed" | null {
  if (value === "signed") return "signed";
  return OUTCOMES.find((o) => o === value) ?? null;
}

/** The landing route's result, as Sign's `?esign=`. */
export function outcomeOfFinish(result: EsignFinish): EsignOutcome | "signed" {
  if (result.kind === "signed") return "signed";
  if (result.kind === "pending") return "pending";
  if (result.reason === "declined") return "failed";
  if (result.reason === "expired") return "expired";
  return "not-recorded";
}

/**
 * An attempt still remembered on the draft, read again on arriving at Sign. An open one
 * means the person came back without finishing; `finish` means it succeeded and only the
 * landing route's recording is left to do.
 */
export function outcomeOnArrival(status: TransactionStatus): EsignOutcome | "finish" {
  if (status === "SUCCESS") return "finish";
  if (status === "FAILURE") return "failed";
  if (status === "EXPIRED") return "expired";
  return "unfinished";
}

/**
 * The reason "Unable to e-sign?" starts on when the filer turns to paper from an attempt's
 * outcome: the window has just said what went wrong, so it isn't asked again blank. Only
 * a fair reading is given, and it stays selected for the filer to change: a lapsed request
 * is most often an OTP that never came; no answer, or a signature that couldn't be added,
 * is the service. A cancel or a Back says nothing about why, so it gets none (2026-12-11).
 */
export function paperReasonAfter(outcome: EsignOutcome): PaperFallbackReason | null {
  if (outcome === "expired") return "otp-not-received";
  if (outcome === "pending" || outcome === "not-recorded") return "server-not-responding";
  return null;
}
