/**
 * Whether the Sign step can be opened, and whether it can offer signing yet (issue #82).
 *
 * Signing waits for a complete filing, the way paying waits for signing. Until every
 * section is complete, the steps menu locks Sign and says why; Preview, which lists what
 * is left, is the way in ("Continue to sign"). A filing saved on the backend case is
 * checked again there and frozen with the copy everyone signs. If Sign is still reached
 * without that (a bookmark, a case returned to draft), it checks on arrival: the check
 * only reads, and freezing stays an act the filer chooses (the step's own "Continue to
 * signing"), never a side effect of opening a step.
 */

import { isNotIntegratedError } from "@/lib/data/source";

import { sectionComplete } from "./selectors";
import type { FilingDraft } from "./types";
import type { SigningPackageState } from "./use-signing-package";
import type { ValidationError } from "./validation";

/**
 * True while Sign stays locked: the filing is not complete (Preview's rule) and nothing has
 * gone out for signature yet. A complaint already sent, signed, uploaded, filed or returned
 * by scrutiny keeps its Sign step, so signatures in progress are never hidden.
 */
export function signStepLocked(draft: FilingDraft): boolean {
  if (draft.status === "filed" || draft.scrutinyReturn) return false;
  const { sign } = draft;
  if (sign.requestedAt !== null || sign.signedCopy || Object.keys(sign.signed).length > 0) {
    return false;
  }
  return !sectionComplete(draft, "preview");
}

/** The completeness check Sign runs on arrival when the case has no signing copy. */
export type EntryCheck =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "valid" }
  | { status: "invalid"; problems: ValidationError[] }
  | { status: "failed"; error: unknown };

/** What the step's signing action shows. */
export type SignReadiness =
  /** Nothing stands in the way: the step behaves as it always has. */
  | { status: "ready" }
  /** Still finding out; signing is not offered yet. */
  | { status: "checking" }
  /** The court needs these first; each names the section it belongs to. */
  | { status: "missing"; problems: ValidationError[] }
  /** Complete, but not yet frozen with its signing copy. */
  | { status: "unprepared" }
  /** The check could not run (offline, session ended). */
  | { status: "check-failed"; error: unknown };

/** True when the case has no signing copy yet, so Sign must check before offering signing. */
export function needsEntryCheck(caseEsign: boolean, pkg: SigningPackageState): boolean {
  return caseEsign && pkg.status === "ready" && pkg.pkg === null;
}

export function signReadiness(
  caseEsign: boolean,
  pkg: SigningPackageState,
  check: EntryCheck,
): SignReadiness {
  // Drafts that never reached the backend, scrutiny corrections and filed cases sign as before.
  if (!caseEsign) return { status: "ready" };
  if (pkg.status === "loading" || pkg.status === "idle") return { status: "checking" };
  // An open package is the proof the case was checked and prepared. A package that could
  // not be read keeps today's behaviour: the e-sign start reports it.
  if (!needsEntryCheck(caseEsign, pkg)) return { status: "ready" };
  switch (check.status) {
    case "idle":
    case "checking":
      return { status: "checking" };
    case "valid":
      return { status: "unprepared" };
    case "invalid":
      // Refused with nothing named: still not signable, but there is nowhere to send them,
      // so preparing (which the backend refuses again) is not offered either.
      return { status: "missing", problems: check.problems };
    case "failed":
      // A backend without the check must not lock the filer out of signing.
      return isNotIntegratedError(check.error)
        ? { status: "unprepared" }
        : { status: "check-failed", error: check.error };
  }
}
