import type { useTranslations } from "next-intl";

import { isNotIntegratedError } from "@/lib/data/source";
import { isDscAgentError, type DscAgentFailure } from "@/lib/esign/dsc-agent";
import type { EsignStart } from "@/lib/filing/case-esign";
import { signingFailure, type SigningFailure } from "@/lib/filing/signing-package";

type Translate = ReturnType<typeof useTranslations>;

/** Why e-signing could not start or finish, as one thing to tell the person. */
export type EsignProblem =
  | Exclude<EsignStart["kind"], "redirect" | "client-signature">
  | SigningFailure
  | "not-connected"
  /** The backend offers neither Aadhaar e-sign nor a DSC. */
  | "no-methods"
  /** The DSC utility on this computer gave no signature (`DscAgentFailure`). */
  | `dsc-${DscAgentFailure["kind"]}`;

/** Which way of signing the problem came from, where the sentence names it. */
export type EsignInstrument = "aadhaar" | "dsc";

/** The problem a failed signing call reports, with the DSC utility's reason if it gave one. */
export function esignProblemOf(error: unknown): { problem: EsignProblem; detail?: string } {
  if (isDscAgentError(error)) {
    const { failure } = error;
    return failure.kind === "failed"
      ? { problem: "dsc-failed", detail: failure.message || undefined }
      : { problem: `dsc-${failure.kind}` };
  }
  if (isNotIntegratedError(error)) return { problem: "not-connected" };
  return { problem: signingFailure(error) };
}

/**
 * The sentence for each problem. A 403 from the e-sign service does not say why (not a
 * signer, already signed, or someone else signing), so it reads as "not right now" rather
 * than guessing which. `detail` is the DSC utility's own reason, when it gave one.
 */
export function esignProblemMessage(
  t: Translate,
  problem: EsignProblem,
  { instrument = "aadhaar", detail }: { instrument?: EsignInstrument; detail?: string } = {},
): string {
  const dsc = instrument === "dsc";
  switch (problem) {
    case "not-a-signer":
      return t("esign_onlyComplainantsSign");
    case "already-signed":
      return t("esign_alreadySigned");
    case "no-package":
      return t("esign_notReadyToSign");
    case "bad-provider":
      return dsc ? t("esign_dscCouldNotStart") : t("esign_couldNotOpen");
    case "not-permitted":
      return t("esign_notPermittedNow");
    case "in-progress":
      return t("esign_someoneElseSigning");
    case "stale-copy":
      return t("esign_complaintChanged");
    case "unavailable":
      return dsc ? t("esign_dscUnavailable") : t("esign_unavailable");
    case "no-methods":
      return t("esign_noMethods");
    case "session-ended":
      return t("esign_sessionEnded");
    case "unreachable":
      return t("esign_unreachable");
    case "not-connected":
      return dsc ? t("esign_dscNotConnected") : t("esign_notConnected");
    case "certificate-not-permitted":
      return t("esign_certificateNotPermitted");
    case "signature-mismatch":
      return t("esign_signatureMismatch");
    case "too-late":
      return t("esign_tooLate");
    case "dsc-unreachable":
      return t("esign_dscUnreachable");
    case "dsc-failed":
      return detail ? t("esign_dscFailed", { reason: detail }) : t("esign_dscFailedNoReason");
    case "dsc-bad-address":
      return t("esign_dscCouldNotStart");
    case "other":
      return dsc ? t("esign_dscCouldNotStart") : t("esign_couldNotStart");
  }
}
