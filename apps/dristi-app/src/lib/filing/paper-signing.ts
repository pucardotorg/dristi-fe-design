/**
 * Paper signing (`SIG-05`): the complaint is signed by hand, uploaded, and each complainant
 * (or their PoA holder, or an institution's authorised representative) confirms it with an
 * OTP sent to their own number, which they read out and the uploader types in. Advocates
 * sign by hand only: they are added by bar ID, so there is no number to prove (product,
 * 2026-12-10).
 *
 * The rows are `phoneConfirmers()`. This module says whose number a row stands for, so a
 * missing one can be added in the signing window itself, and sends and checks the OTP
 * through the case repository.
 */

import { isIndianMobile, toNationalMobile } from "@/lib/auth/mobile";

import { getCaseFilingRepository } from "./data";
import { mobileConflicts, type MobileOwner } from "./mobile-conflicts";
import { confirmerSlot, phoneConfirmed, phoneConfirmers } from "./selectors";
import type { FilingDraft, PhoneConfirmer, StoredFileRef } from "./types";

/** The draft field a confirmer's number is kept in. */
export type ConfirmerNumberField =
  | { kind: "complainant"; index: number }
  | { kind: "poa-holder"; index: number }
  | { kind: "representative"; index: number };

/** Where this confirmer's number lives on the draft, or `null` for an unknown row. */
export function confirmerNumberField(
  draft: FilingDraft,
  confirmerId: string,
): ConfirmerNumberField | null {
  const poa = confirmerId.startsWith("poa-");
  const complainantId = confirmerId.replace(/^(poa|sig-c)-/, "");
  const index = draft.complainants.findIndex((c) => c.id === complainantId);
  if (index < 0) return null;
  if (poa) return { kind: "poa-holder", index };
  return draft.complainants[index].type === "institution"
    ? { kind: "representative", index }
    : { kind: "complainant", index };
}

/**
 * Write a confirmer's number to the field the Complainant section edits, so the section
 * and the signing window show the same number. Call inside the store's `update`.
 */
export function setConfirmerMobile(draft: FilingDraft, confirmerId: string, mobile: string): void {
  const field = confirmerNumberField(draft, confirmerId);
  if (!field) return;
  const c = draft.complainants[field.index];
  if (field.kind === "poa-holder") c.poaHolder.mobile = mobile;
  else if (field.kind === "representative") c.rep.mobile = mobile;
  else c.mobile = mobile;
}

/**
 * Put a signed copy on the draft, the first or a replacement. An OTP confirms the
 * signature on one copy, so a new copy clears every confirmation: each is taken again on
 * it (owner, 2026-12-10). Call inside the store's `update`.
 */
export function attachSignedCopy(draft: FilingDraft, copy: StoredFileRef): void {
  draft.sign.signedCopy = copy;
  draft.sign.confirmed = {};
}

/** Take the signed copy off the draft, and every confirmation made on it. */
export function detachSignedCopy(draft: FilingDraft): void {
  draft.sign.signedCopy = null;
  draft.sign.confirmed = {};
}

/**
 * This confirmer has confirmed the signed copy now on the draft. With no copy there is
 * nothing to have confirmed, whatever an earlier opening of the window left behind.
 */
export function confirmedOnCopy(draft: FilingDraft, person: PhoneConfirmer): boolean {
  return draft.sign.signedCopy !== null && phoneConfirmed(draft, person);
}

/** How many confirmations replacing or removing the signed copy now would clear. */
export function confirmationsOnCopy(draft: FilingDraft): number {
  return phoneConfirmers(draft).filter((p) => confirmedOnCopy(draft, p)).length;
}

/**
 * Another party this confirmer's number clashes with, as the Complainant section reports
 * it (`mobile-conflicts.ts`). An institution's representative is not covered by those
 * rules, so it never clashes here either.
 */
export function confirmerMobileConflict(
  draft: FilingDraft,
  confirmerId: string,
): { other: MobileOwner; onPoaHolderField: boolean } | undefined {
  const field = confirmerNumberField(draft, confirmerId);
  if (!field || field.kind === "representative") return undefined;
  const conflicts = mobileConflicts(draft);
  const other =
    field.kind === "poa-holder"
      ? conflicts.poaHolder[field.index]
      : conflicts.complainant[field.index];
  return other ? { other, onPoaHolderField: field.kind === "poa-holder" } : undefined;
}

/** A confirmer can be sent an OTP: their number is a whole Indian mobile. */
export function hasSendableNumber(person: PhoneConfirmer): boolean {
  return isIndianMobile(toNationalMobile(person.mobile));
}

/**
 * The backend case behind a draft, when the OTP goes through it. A draft with no case (a
 * sample) or a scrutiny-return demo confirms locally, as the rest of its signing does.
 */
function caseFor(draft: FilingDraft): string | null {
  return draft.caseId && !draft.scrutinyReturn ? draft.caseId : null;
}

/** Send each confirmer their OTP. Rejects with the repository's error, unchanged. */
export async function sendConfirmationOtps(
  draft: FilingDraft,
  people: readonly PhoneConfirmer[],
): Promise<void> {
  const caseId = caseFor(draft);
  if (!caseId) return;
  const repo = getCaseFilingRepository();
  for (const person of people) await repo.sendSigningOtp(caseId, confirmerSlot(person.id));
}

/** Whether the OTP typed in for this confirmer is right. A local draft takes any 6 digits. */
export async function verifyConfirmationOtp(
  draft: FilingDraft,
  person: PhoneConfirmer,
  otp: string,
): Promise<boolean> {
  const caseId = caseFor(draft);
  if (!caseId) return /^\d{6}$/.test(otp);
  return getCaseFilingRepository().verifySigningOtp(caseId, confirmerSlot(person.id), otp);
}
