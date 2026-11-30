/**
 * Whether the Sign step can offer signing yet, for a filing saved on the backend case.
 *
 * Signing needs a complete case, frozen with the copy everyone signs prepared. Preview's
 * "Continue to sign" does both, but Sign can be opened from the steps menu without it
 * (issue #82). The steps menu stays open on purpose: instead of blocking the click, Sign
 * checks on arrival and says where to go. The check only reads; freezing the case stays
 * an act the filer chooses (the step's own "Continue to signing"), never a side effect of
 * opening a step.
 */

import { isNotIntegratedError } from "@/lib/data/source";

import type { SigningPackageState } from "./use-signing-package";
import type { ValidationError } from "./validation";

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
