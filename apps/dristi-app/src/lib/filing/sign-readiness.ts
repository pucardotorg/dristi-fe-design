/**
 * Whether the Sign step can be opened, and whether it can offer signing yet (issue #82).
 *
 * Signing waits for a complete filing, the way paying waits for signing. Until every
 * section is complete, the steps menu locks Sign and says why; Preview, which lists what
 * is left, is the way in ("Continue to sign"). Preview itself stays open on an incomplete
 * filing: its summary is drawn from the draft, and its Complaint PDF tab asks the backend
 * first, so the PDF is never rendered from incomplete data (owner, 2026-11-30; the
 * e-filing PRD §5 gates Preview, see `docs/product/open-questions.md`). A filing saved on the backend case is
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
