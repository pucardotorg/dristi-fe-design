/**
 * Whether the Sign step can be opened, and whether it can offer signing yet (issue #82).
 *
 * Signing waits for a complete filing, the way paying waits for signing. Until every
 * section is complete, the steps menu locks Sign and says why; Preview, which lists what
 * is left, is the way in ("Continue to sign"). Preview itself is never blocked: its
 * summary is drawn from the draft, and its Complaint PDF is fetched on an incomplete
 * filing too, with blanks printing as they are (owner, 2026-11-30 and 2026-12-03; the
 * e-filing PRD §5 gates Preview, see `docs/product/open-questions.md`). Only signing and
 * paying need everything in place. A filing saved on the backend case is checked there
 * when Sign is asked for (`readyForSigning`), and the backend's answer decides: what this
 * device finds left is only a hint for it, so a rule here that differs from the backend's,
 * or a backend field not mapped back into the draft, can't hold a ready case on Preview
 * (backend review, 2026-12-11). It is locked with the copy everyone signs only once a way
 * to sign is chosen (`lockForSigning`).
 */

import { signsOnBackend } from "./signing-package";
import type { FilingDraft, UserProfile } from "./types";
import { whatsLeft } from "./whats-left";

/**
 * Something has gone out for signature, been signed or uploaded signed. From then on the
 * filing everyone signs is fixed: parties and documents cannot change under the signatures
 * (PRD §20.2), and each attached file's last page is signed (SIG-09).
 */
export function signingStarted(draft: FilingDraft): boolean {
  const { sign } = draft;
  return sign.requestedAt !== null || !!sign.signedCopy || Object.keys(sign.signed).length > 0;
}

/**
 * The documents are read-only: signing has started, or the case is filed. Viewing still
 * works. A scrutiny return reopens them through the correction round, which decides there
 * which ones may change.
 */
export function documentsLocked(draft: FilingDraft): boolean {
  if (draft.scrutinyReturn) return false;
  return draft.status === "filed" || signingStarted(draft);
}

/**
 * True while Sign stays locked on this device: something is left (`whatsLeft`, the list
 * Preview and the steps menu show: unfinished sections and FIL-06, the filer not on the
 * case) and nothing has gone out for signature yet. A complaint already sent, signed,
 * uploaded, filed or returned by scrutiny keeps its Sign step, so signatures in progress
 * are never hidden. A case on the backend is never locked here: the backend is asked on
 * the way in.
 */
export function signStepLocked(draft: FilingDraft, profile: UserProfile | null): boolean {
  if (draft.status === "filed" || draft.scrutinyReturn) return false;
  if (signingStarted(draft)) return false;
  if (signsOnBackend(draft)) return false;
  return whatsLeft(draft, profile).length > 0;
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
