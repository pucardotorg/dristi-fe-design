/**
 * Whether Preview and Sign can be opened, and whether Sign can offer signing yet (issue #82).
 *
 * Preview and the complaint PDF open only once every mandatory field is filled (e-filing
 * PRD §5 Gating, `FIL-03`, §16): the PDF is not rendered from incomplete data. Signing
 * comes after Preview, so it waits too. Until then the steps menu locks both and lists
 * what is left; Preview's "Continue to sign" is the way into signing. A filing saved on the backend case is
 * checked again there and frozen with the copy everyone signs. A complete case opened from
 * the steps menu instead has no signing copy yet: the step's own "Continue to signing"
 * prepares it, so freezing stays an act the filer chooses, never a side effect of opening
 * a step. The rail's lock means an incomplete filing never gets here, so the step does
 * not check completeness again (owner, 2026-11-30).
 */

import { sectionComplete } from "./selectors";
import type { FilingDraft } from "./types";
import type { SigningPackageState } from "./use-signing-package";

/**
 * True while Preview (and Sign after it) stays locked: the filing is not complete and
 * nothing has gone out for signature yet. A complaint already sent, signed, uploaded, filed or returned
 * by scrutiny keeps its Sign step, so signatures in progress are never hidden.
 */
export function previewLocked(draft: FilingDraft): boolean {
  if (draft.status === "filed" || draft.scrutinyReturn) return false;
  const { sign } = draft;
  if (sign.requestedAt !== null || sign.signedCopy || Object.keys(sign.signed).length > 0) {
    return false;
  }
  return !sectionComplete(draft, "preview");
}

/** What the step's signing action shows. */
export type SignReadiness =
  /** Nothing stands in the way: the step behaves as it always has. */
  | { status: "ready" }
  /** Still reading the case's signing copy; signing is not offered yet. */
  | { status: "checking" }
  /** Complete, but not yet frozen with its signing copy. */
  | { status: "unprepared" };

export function signReadiness(caseEsign: boolean, pkg: SigningPackageState): SignReadiness {
  // Drafts that never reached the backend, scrutiny corrections and filed cases sign as before.
  if (!caseEsign) return { status: "ready" };
  if (pkg.status === "loading" || pkg.status === "idle") return { status: "checking" };
  // An open package is the proof the case was checked and prepared. A package that could
  // not be read keeps today's behaviour: the e-sign start reports it.
  if (pkg.status === "ready" && pkg.pkg === null) return { status: "unprepared" };
  return { status: "ready" };
}
