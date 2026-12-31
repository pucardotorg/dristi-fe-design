/**
 * The backend's signing package (dristi-be PR 355): reading it, and working out which of
 * its signatories is the person at this keyboard and which rows of the Sign step's roster
 * each of them fills.
 *
 * The roster on the Sign step is still built from the draft (`signatories` in
 * `selectors.ts`): one slot per complainant, `sig-c-<complainant id>`. The package lists
 * backend participants instead: each complainant and each PoA holder. A complainant's
 * slot counts as signed once every package signatory saved for that complainant has
 * signed (`signedSlots`).
 */

import { isApiError } from "@/lib/api";
import { isSessionEndedResponse } from "@/lib/auth/session-ended";

import { sameMobile } from "./selectors";
import type {
  Complainant,
  FilingDraft,
  PackagePlaceholder,
  PackageSignatory,
  SignInstrument,
  SigningPackage,
  UserProfile,
} from "./types";

/* ─────────────────────────────── Backend → app shape ────────────────────────────── */

export type SigningPackageResponse = {
  case_id?: unknown;
  signing_round?: unknown;
  status?: unknown;
  complaint_file_id?: unknown;
  signing_file_id?: unknown;
  current_file_id?: unknown;
  page_count?: unknown;
  affidavit_page?: unknown;
  signatories?: unknown;
  signature_placeholders?: unknown;
  signing_option?: unknown;
  physical_upload?: unknown;
};

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const num = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function toSignatory(row: unknown): PackageSignatory[] {
  if (!isRecord(row) || typeof row.case_participant_id !== "string") return [];
  return [
    {
      caseParticipantId: row.case_participant_id,
      name: text(row.name),
      label: text(row.label),
      hasSigned: row.has_signed === true,
      ...(typeof row.is_me === "boolean" ? { isMe: row.is_me } : {}),
      ...(typeof row.confirmed === "boolean" ? { confirmed: row.confirmed } : {}),
    },
  ];
}

/** The paper upload's time, or `null` until a copy signed on paper is uploaded. */
function toPaperUpload(value: unknown): SigningPackage["paperUpload"] {
  if (!isRecord(value)) return null;
  const uploadedAt = text(value.uploaded_at);
  return uploadedAt ? { uploadedAt } : null;
}

function toPlaceholder(row: unknown): PackagePlaceholder[] {
  if (!isRecord(row) || typeof row.case_participant_id !== "string") return [];
  return [
    {
      caseParticipantId: row.case_participant_id,
      page: num(row.page),
      x: num(row.x),
      y: num(row.y),
      width: num(row.width),
      height: num(row.height),
      signerName: text(row.signer_name),
      reason: text(row.reason),
    },
  ];
}

export function toSigningPackage(body: SigningPackageResponse | null): SigningPackage {
  const caseId = text(body?.case_id);
  const currentFileId = text(body?.current_file_id);
  if (!caseId || !currentFileId) {
    throw new Error("Unexpected signing package response from the case service.");
  }
  return {
    caseId,
    signingRound: num(body?.signing_round),
    status: text(body?.status),
    complaintFileId: text(body?.complaint_file_id),
    signingFileId: text(body?.signing_file_id),
    currentFileId,
    pageCount: num(body?.page_count),
    affidavitPage: num(body?.affidavit_page),
    signatories: Array.isArray(body?.signatories) ? body.signatories.flatMap(toSignatory) : [],
    placeholders: Array.isArray(body?.signature_placeholders)
      ? body.signature_placeholders.flatMap(toPlaceholder)
      : [],
    signingOption: body?.signing_option === "PHYSICAL" ? "PHYSICAL" : "DIGITAL",
    paperUpload: toPaperUpload(body?.physical_upload),
  };
}

/** This round is signed on paper: a signed copy is uploaded and each signatory confirms it. */
export function signsOnPaper(pkg: SigningPackage | null | undefined): boolean {
  return pkg?.signingOption === "PHYSICAL";
}

/* ─────────────────────────────── Who is signing ─────────────────────────────────── */

/** The backend participants a complainant record was saved as (itself and its PoA holder). */
function participantIdsOf(c: Complainant): string[] {
  const ids = [...(c.caseParticipantIds ?? [])];
  if (c.savedPoaHolder?.participantId) ids.push(c.savedPoaHolder.participantId);
  return ids;
}

/** The roster slot (`sig-c-<id>`) a backend participant fills, or `null` if none. */
export function slotFor(draft: FilingDraft, caseParticipantId: string): string | null {
  const c = draft.complainants.find((x) => participantIdsOf(x).includes(caseParticipantId));
  return c ? `sig-c-${c.id}` : null;
}

/**
 * The backend participants the signed-in person signs as.
 *
 * When the backend marks them (`isMe`), that is the answer. Until it does, they are
 * worked out the way the backend matches a signer without an account of their own: the
 * mobile number given for them in the complaint is the one signed in with. A complainant
 * signs with their own number; a PoA holder with the holder's. Nobody is "you" by default:
 * an advocate, or anyone not on the complaint, matches nothing.
 */
export function mySignatories(
  pkg: SigningPackage,
  draft: FilingDraft,
  profile: UserProfile | null,
): PackageSignatory[] {
  if (pkg.signatories.some((s) => s.isMe !== undefined)) {
    return pkg.signatories.filter((s) => s.isMe === true);
  }
  const mobile = profile?.mobile ?? "";
  if (!mobile) return [];
  const mine = new Set<string>();
  for (const c of draft.complainants) {
    if (sameMobile(mobile, c.mobile)) c.caseParticipantIds?.forEach((id) => mine.add(id));
    const holder = c.savedPoaHolder?.participantId;
    if (holder && c.poa === "yes" && sameMobile(mobile, c.poaHolder.mobile)) mine.add(holder);
  }
  return pkg.signatories.filter((s) => mine.has(s.caseParticipantId));
}

/**
 * The next signature the signed-in person owes, with where it goes: the first of theirs
 * not yet signed, in the package's order. `null` when they owe none, or are not a
 * signatory at all.
 *
 * Always the first, so the page that handles the return from C-DAC (which is told only
 * the transaction) finds the same one again.
 */
export function nextSignature(
  pkg: SigningPackage,
  draft: FilingDraft,
  profile: UserProfile | null,
): { signatory: PackageSignatory; placeholder: PackagePlaceholder } | null {
  for (const signatory of mySignatories(pkg, draft, profile)) {
    if (signatory.hasSigned) continue;
    const placeholder = pkg.placeholders.find(
      (p) => p.caseParticipantId === signatory.caseParticipantId,
    );
    if (placeholder) return { signatory, placeholder };
  }
  return null;
}

/**
 * The roster slots every one of whose backend signatories has signed. A slot the package
 * does not cover (an advocate's, today) is never in it.
 */
export function signedSlots(draft: FilingDraft, pkg: SigningPackage): string[] {
  return [...slotsOnPackage(draft, pkg)].filter(([, signed]) => signed).map(([slot]) => slot);
}

/**
 * Slots this browser shows as e-signed that the package does not: the case went back to
 * draft and was prepared again (a new round starts unsigned), from this tab or any other.
 * The package is the record of Aadhaar signatures, so these marks are void. Slots the
 * package does not cover, and signatures made another way, are left alone.
 */
export function voidedSlots(draft: FilingDraft, pkg: SigningPackage): string[] {
  return [...slotsOnPackage(draft, pkg)]
    .filter(([slot, signed]) => !signed && draft.sign.signed[slot]?.with === "aadhaar")
    .map(([slot]) => slot);
}

/**
 * Bring the draft's e-signature marks in line with the package, the record of them: slots
 * the package says are signed are marked signed (made elsewhere: by another party, on
 * another device, or on the return from C-DAC), and marks the package no longer has are
 * cleared. `at` stamps a newly marked slot and `instrument` says how it was signed: a DSC
 * signed in this window says so, and anything else is read as Aadhaar, the only other way
 * the package is signed. Returns whether anything changed.
 */
export function applySigningPackage(
  draft: FilingDraft,
  pkg: SigningPackage,
  at: string,
  instrument: SignInstrument = "aadhaar",
): boolean {
  const voided = voidedSlots(draft, pkg);
  const newlySigned = signedSlots(draft, pkg).filter((slot) => !draft.sign.signed[slot]);
  if (!voided.length && !newlySigned.length) return false;
  for (const slot of voided) delete draft.sign.signed[slot];
  if (newlySigned.length) {
    // On paper the backend marks everyone signed at once, when the last of them confirms
    // the uploaded copy; otherwise the complaint is out for e-signature, whoever sent it.
    const paper = signsOnPaper(pkg);
    draft.sign.mode = paper ? "upload" : "digital";
    draft.sign.requestedAt ??= at;
    const made = paper ? "paper" : instrument;
    for (const slot of newlySigned) draft.sign.signed[slot] ??= { at, with: made };
  } else if (Object.keys(draft.sign.signed).length === 0) {
    // A new round starts unsigned, and the question how to sign is asked again.
    draft.sign.requestedAt = null;
  }
  return true;
}

/** Each roster slot the package covers, and whether all its signatories have signed. */
function slotsOnPackage(draft: FilingDraft, pkg: SigningPackage): Map<string, boolean> {
  const bySlot = new Map<string, boolean>();
  for (const s of pkg.signatories) {
    const slot = slotFor(draft, s.caseParticipantId);
    if (!slot) continue;
    bySlot.set(slot, (bySlot.get(slot) ?? true) && s.hasSigned);
  }
  return bySlot;
}

/* ─────────────────────────────── Signing again ──────────────────────────────────── */

/**
 * Whether the case read says it is in a round after its first filing: scrutiny returned it,
 * the filer submitted the corrections, and the backend cleared every signature and put it
 * back in `PENDING_SIGN` (`return_to_signing`); or that round is signed and the case waits
 * in `PENDING_PAYMENT` for a fee the correction raised. The case keeps its first filing
 * date, which is how either is told apart from a first round (the sandbox never gives one).
 */
export function signsAgain(read: { status?: string; filed_at?: string | null }): boolean {
  return (read.status === "PENDING_SIGN" || read.status === "PENDING_PAYMENT") && !!read.filed_at;
}

/** Whether the draft holds any signature, signed copy or phone confirmation. */
function holdsSignatures(draft: FilingDraft): boolean {
  return (
    Object.keys(draft.sign.signed).length > 0 ||
    !!draft.sign.signedCopy ||
    Object.keys(draft.sign.confirmed).length > 0
  );
}

/**
 * Take an earlier round off the draft: back to a draft with no signatures (any slot's,
 * advocates' too), signed copy, confirmations or requests, and the way to sign asked again
 * (the backend resets it to digital). The court fee paid in the first round stays recorded:
 * it still counts (the backend bills only an increase after a correction), and its receipt
 * is what the filed record shows once the case is filed again (`markFiledFromCase`). Oaths
 * carry over, as the backend keeps them unless scrutiny flagged one (`OTH-5`); the
 * accused's process choices stay too.
 */
function reopenForSigning(draft: FilingDraft): void {
  draft.status = "draft";
  draft.filedAt = null;
  draft.sign.mode = "digital";
  draft.sign.requestedAt = null;
  draft.sign.notified = {};
  draft.sign.signed = {};
  draft.sign.signedCopy = null;
  draft.sign.paperFallback = null;
  draft.sign.esignAttempt = null;
  draft.sign.confirmed = {};
  draft.sign.signingRound = undefined;
}

/**
 * Note on the draft which signing round its signing state belongs to, when this browser
 * takes a package as current (it just locked the case and made the copy). A later read
 * then knows the choices made here are this round's. Returns whether anything changed.
 */
export function recordSigningRound(draft: FilingDraft, pkg: SigningPackage): boolean {
  if (draft.sign.signingRound === pkg.signingRound) return false;
  draft.sign.signingRound = pkg.signingRound;
  return true;
}

/**
 * Clear what an earlier round left on a draft whose case is in a round after its filing
 * (`signsAgain`), whichever browser filed or signed it. `pkg` is the case's open signing
 * package, `null` when it has none; never call this when the package could not be read,
 * or a failed read would wipe real signatures.
 *
 * - No package: nobody has signed this round, by any method (a paper copy is uploaded to
 *   the package too), so a filing, a signature, a signed copy or a confirmation here, or a
 *   round noted, is from an earlier round: the draft is reopened.
 * - A package: it is this round's record, and its `signingRound` says which round that is.
 *   A draft noted for that round is left alone, so choices made in it stay. A draft noted
 *   for another round, or for none (it never saw this round: filed, or signed on round 1),
 *   is reopened and noted for this one.
 *
 * Returns whether anything changed. Run before `applySigningPackage`.
 */
export function clearEarlierRound(draft: FilingDraft, pkg: SigningPackage | null): boolean {
  if (!pkg) {
    const earlier =
      draft.status === "filed" || holdsSignatures(draft) || draft.sign.signingRound !== undefined;
    if (!earlier) return false;
    reopenForSigning(draft);
    return true;
  }
  if (draft.sign.signingRound === pkg.signingRound) return false;
  reopenForSigning(draft);
  draft.sign.signingRound = pkg.signingRound;
  return true;
}

/** Statuses a case is in once it has been filed: paid (or owing nothing) and sent on. */
const FILED_STATUSES: ReadonlySet<string> = new Set([
  "UNDER_SCRUTINY",
  "PENDING_REGISTRATION",
  "REGISTERED",
]);

/**
 * Mark the draft filed when the case read says the case has been filed and the draft does
 * not show it yet. A case signed again after a correction usually owes no further fee, so
 * the backend files it on the last signature and nothing is paid in this browser to mark
 * it; a case paid in another browser is the same. `PENDING_CORRECTION` is left out: the
 * draft then waits for the corrections, which the scrutiny screen handles. Returns whether
 * anything changed.
 */
export function markFiledFromCase(
  draft: FilingDraft,
  read: { status?: string; filed_at?: string | null },
): boolean {
  if (draft.status === "filed" || !read.status || !FILED_STATUSES.has(read.status)) return false;
  draft.status = "filed";
  draft.filedAt = read.filed_at ?? draft.filedAt ?? null;
  return true;
}

/* ─────────────────────────────── Leaving Sign ───────────────────────────────────── */

/**
 * Whether this draft is signed on its backend case (Aadhaar e-sign of the copy "Continue to
 * sign" prepared). A draft never saved to the backend stays the in-browser demo; so does a
 * scrutiny correction, and a filed case has nothing left to sign.
 */
export function signsOnBackend(
  draft: Pick<FilingDraft, "caseId" | "status" | "scrutinyReturn">,
): boolean {
  return !!draft.caseId && !draft.scrutinyReturn && draft.status !== "filed";
}

export type LeavingSign = {
  /** Someone has signed this version of the complaint. */
  anySigned: boolean;
  /** The draft is marked as sent for signature ("Sign digitally" was chosen). */
  requested: boolean;
  /** The filing is signed on the backend case (Aadhaar e-sign), not the in-browser demo. */
  backendCase: boolean;
  /**
   * The backend case is locked for signing: a way to sign was chosen and the signing copy
   * made. Ignored off the backend.
   */
  locked?: boolean;
};

/**
 * Whether leaving Sign asks first, because leaving loses something. A signature always
 * counts. On the backend case, so does the lock: choosing a way to sign is the commitment,
 * and going back recalls it. Off the backend, "Sign digitally" stands for the same thing.
 */
export function leavingSignAsks({
  anySigned,
  requested,
  backendCase,
  locked = false,
}: LeavingSign): boolean {
  return anySigned || (backendCase ? locked : requested);
}

/* ─────────────────────────────────── Errors ─────────────────────────────────────── */

/** "There is no open signing package for this case": the GET answers 404. */
export function isNoSigningPackage(error: unknown): boolean {
  return isApiError(error) && error.kind === "http" && error.status === 404;
}

/** Why a signing step failed, for the screen to say in its own words. */
export type SigningFailure =
  | "not-permitted"
  | "in-progress"
  | "stale-copy"
  | "unavailable"
  | "session-ended"
  | "unreachable"
  /** A DSC that is not the one registered to the signer. */
  | "certificate-not-permitted"
  /** A DSC signature the backend found missing, broken, or not over this document. */
  | "signature-mismatch"
  /** The signature arrived after the attempt had expired. */
  | "too-late"
  | "other";

/**
 * Registered codes the signing calls branch on:
 * E03005 (not permitted to sign: not a signer, already signed, wrong file, or someone else
 * is signing; the backend does not say which), E03011 and E07039 (a signing is in progress),
 * E07038 (signed an older copy), E03026 / E03008 / E03028 (e-sign is switched off, not set
 * up, or the method is not enabled), the DSC completion's E03032 (certificate not
 * permitted), E03029-E03031 (signature missing, invalid, or not over this document) and
 * E03014 (arrived too late), and E00102 / E00103 or a 401 (the sign-in has ended, whatever
 * the status).
 */
export function signingFailure(error: unknown): SigningFailure {
  if (!isApiError(error)) return "other";
  if (error.kind === "network" || error.kind === "timeout") return "unreachable";
  if (error.kind !== "http") return "other";
  // Before any 403 reading: E00102 has arrived as a 403 (dristi-fe-develop#102).
  if (isSessionEndedResponse(error)) return "session-ended";
  if (error.hasCode("E03011") || error.hasCode("E07039")) return "in-progress";
  if (error.hasCode("E07038")) return "stale-copy";
  if (error.hasCode("E03026") || error.hasCode("E03008") || error.hasCode("E03028")) {
    return "unavailable";
  }
  if (error.hasCode("E03032")) return "certificate-not-permitted";
  if (error.hasCode("E03029") || error.hasCode("E03030") || error.hasCode("E03031")) {
    return "signature-mismatch";
  }
  if (error.hasCode("E03014")) return "too-late";
  if (error.hasCode("E03005")) return "not-permitted";
  if (error.status === 403) return "not-permitted";
  return "other";
}

/** The reason recorded on the case when the filer goes back to edit it from Sign. */
export const RETURN_TO_DRAFT_REASON = "Returned to edit the filing from the Sign step.";
