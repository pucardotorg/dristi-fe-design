/** Derived reads over the draft — pure functions so screens and the shell agree. */

import { isIndianMobile, toNationalMobile } from "@/lib/auth/mobile";
import { advocateSigning, signingRules } from "./config";
import { mobileFieldCopy } from "./content";
import { emailIssue, nameIssue, placeIssue, streetIssue } from "./field-rules";
import {
  addDays,
  addMonths,
  addressToString,
  daysBetween,
  nameList,
  toLongDate,
  todayIso,
} from "./format";
import {
  ACCOUNT_NUMBER_PATTERN,
  CHEQUE_NUMBER_PATTERN,
  IFSC_PATTERN,
  normaliseAccountNumber,
} from "./lookups";
import { KERALA_FEES, type FeeSchedule } from "@/lib/court/fees";
import {
  caseFilingLabel,
  CHANNEL_FEE,
  defaultProcessRounds,
  DELIVERY_MIN_ROUNDS,
  NATURE_OF_DEBT,
  PROCESS_OPTIONS,
} from "./options";
import { sectionOpened, type DraftProgress } from "./draft-progress";
import { WALK_ORDER } from "./steps";
import type {
  Accused,
  Address,
  AddressBlock,
  Advocate,
  CaseDocument,
  CaseSummary,
  ChequeDetails,
  Complainant,
  DemandNotice,
  ISODate,
  DocumentGroup,
  FilingDraft,
  Intake,
  IntakeGroup,
  IntakeSlot,
  PhoneConfirmer,
  SignInstrument,
  Signatory,
  StepId,
  UserProfile,
  Witness,
} from "./types";

/* ───────────────────────────── Intake ──────────────────────────────── */

export function intakeSlots(intake: Intake): IntakeSlot[] {
  return [
    ...intake.cheques.flatMap((g) => g.slots),
    ...intake.notices.flatMap((g) => g.slots),
    ...intake.parties.flatMap((g) => g.slots),
    ...intake.supporting,
  ];
}

export function findIntakeSlot(intake: Intake, key: string): IntakeSlot | undefined {
  return intakeSlots(intake).find((s) => s.key === key);
}

/** The slot a list-of-documents row mirrors. Keys gain a "-2" suffix after a remove/add. */
export function resolveIntakeSlot(intake: Intake, key: string): IntakeSlot | undefined {
  const slots = intakeSlots(intake);
  return slots.find((s) => s.key === key) ?? slots.find((s) => s.key.startsWith(`${key}-`));
}

export function findDocumentRow(groups: DocumentGroup[], id: string): CaseDocument | undefined {
  for (const group of groups) {
    const row = group.docs.find((d) => d.id === id);
    if (row) return row;
  }
  return undefined;
}

/**
 * The list-of-documents row that mirrors an intake slot, if the list shows that slot.
 * Exact: rows carry their slot's own key, and a prefix would read `c2f`'s row for `c2f-2`.
 */
export function rowForSlot(groups: DocumentGroup[], slotKey: string): CaseDocument | undefined {
  for (const group of groups) {
    const row = group.docs.find((d) => d.intakeKey === slotKey);
    if (row) return row;
  }
  return undefined;
}

/**
 * The list-of-documents group that holds a party's rows, found by the party's slot keys.
 * Those stay with the party when one before it is removed; the group's id is its
 * position (`complainant-2`), which does not.
 */
export function documentGroupForParty(
  groups: DocumentGroup[],
  party: IntakeGroup,
): DocumentGroup | undefined {
  const keys = new Set(party.slots.map((s) => s.key));
  return groups.find((g) => g.docs.some((d) => !!d.intakeKey && keys.has(d.intakeKey)));
}

/* ───────────────────────────── Parties ─────────────────────────────── */

export function complainantLabel(c: Complainant, index: number): string {
  return c.name || c.entName || `Complainant ${index + 1}`;
}

/** A company's CIN: listing, industry code, state, year, ownership, registration number. */
const CIN_PATTERN = /^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/;
/** An income-tax PAN: five letters, four digits, one letter. */
const PAN_PATTERN = /^[A-Z]{5}\d{4}[A-Z]$/;

/** Upper-cased, spaces dropped — how a CIN or PAN is typed is not part of the number. */
export function normaliseCinPan(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

/** Well-formed as either a CIN or a PAN. Says nothing about whether it is registered. */
export function isCinOrPan(value: string): boolean {
  const v = normaliseCinPan(value);
  return CIN_PATTERN.test(v) || PAN_PATTERN.test(v);
}

/**
 * Indexes of institutional complainants with no usable CIN or PAN — empty, or not in
 * either format — and no declaration skipping it. Individuals are never asked for one.
 */
export function complainantsMissingCinPan(complainants: Complainant[]): number[] {
  return complainants.flatMap((c, i) => (cinPanAnswered(c) ? [] : [i]));
}

/**
 * The CIN or PAN is mandatory for an institution, but skippable by declaration
 * (`LIT-18a`): answered means a valid one, or the declaration on record.
 */
export function cinPanAnswered(c: Complainant): boolean {
  if (c.type !== "institution") return true;
  return isCinOrPan(c.entCinPan ?? "") || !!c.entCinPanSkippedAt;
}

/** Complainant names as the advocate multi-select shows them. */
export function complainantChoices(complainants: Complainant[]): string[] {
  return complainants.map((c, i) => `Complainant ${i + 1}${c.name ? `: ${c.name}` : ""}`);
}

/**
 * A complainant who has said they appear as a party in person conducts the case
 * themselves, so no advocate goes on record for them and none signs in their place.
 */
export function isPartyInPerson(c: Complainant): boolean {
  return c.pip === "yes";
}

/** Complainant indices that an advocate may be put on record for. */
export function representedIndices(complainants: Complainant[]): number[] {
  return complainants.flatMap((c, i) => (isPartyInPerson(c) ? [] : [i]));
}

export function advocateName(a: Advocate): string {
  return a.name.trim();
}

/** An advocate row counts as filled in once it carries a name or a bar number. */
export function advocateNamed(a: Advocate): boolean {
  return !!(a.name.trim() || a.barNumber.trim());
}

/** The advocates put on record for one complainant, by that complainant's index. */
export function advocatesForComplainant(advocates: Advocate[], index: number): Advocate[] {
  return advocates.filter((a) => advocateNamed(a) && a.forComplainants.includes(index));
}

export function accusedLabel(a: Accused, index: number): string {
  return a.name.trim() || `Accused ${index + 1}`;
}

/**
 * Every postal field is filled — what the backend needs to accept an address (its
 * `missing_fields` over `POSTAL_FIELDS`: line1, city, pincode, district, state; dristi-be
 * spec 0020 §4.2). The tick uses this so a section only goes green when `validate` would
 * accept it, rather than on a single line of an address.
 */
export function addressFilled(addr: Address): boolean {
  return !!(
    addr.line1.trim() &&
    addr.city.trim() &&
    addr.pin.trim() &&
    addr.district.trim() &&
    addr.state.trim()
  );
}

/** An address block complete enough to file; `needsPolice` adds a police station (accused only). */
export function addressBlockComplete(block: AddressBlock, needsPolice: boolean): boolean {
  return addressFilled(block.addr) && (!needsPolice || !!(block.police ?? "").trim());
}

/** A mobile number the backend would accept (a valid Indian mobile), so it is actually saved. */
export function hasValidMobile(value: string): boolean {
  return isIndianMobile(toNationalMobile(value));
}

/** A mobile or email that would actually reach the backend; a malformed one is left out. */
export function reachableBy(contact: { mobile: string; email: string }): boolean {
  return hasValidMobile(contact.mobile) || (!!contact.email.trim() && !emailIssue(contact.email));
}

/** An age the backend would store — a positive integer (`age_at_filing` not null). */
export function hasAge(value: string): boolean {
  return /^\d+$/.test(value.trim());
}

/*
 * Values the field rules refuse (`field-rules.ts`), on the fields the step shows. Each one is
 * already red under its field; Continue takes the filer to the first of them, and the party
 * does not count as complete until it is put right, so Sign stays locked. They mirror the
 * screens' branches: a value left in a field that is not on screen (a type switched away
 * from) must not stop Continue with nothing to show.
 */

function addressRuleIssue(addr: Address): boolean {
  return !!(placeIssue(addr.city) || streetIssue(addr.line1));
}

function emailsRuleIssue(contacts: { email: string }[]): boolean {
  return contacts.some((c) => !!emailIssue(c.email));
}

/** Whether this complainant has a value the field rules refuse. */
export function complainantRuleIssue(c: Complainant): boolean {
  if (c.type === "institution") {
    return (
      !!emailIssue(c.entEmail) ||
      addressRuleIssue(c.entAddr) ||
      !!nameIssue(c.rep.name) ||
      !!emailIssue(c.rep.email) ||
      addressRuleIssue(c.rep.addr)
    );
  }
  const h = c.poaHolder;
  const holderShown = c.pip !== "yes" && c.poa === "yes";
  return (
    !!nameIssue(c.name) ||
    !!emailIssue(c.email) ||
    addressRuleIssue(c.res) ||
    (c.permSame === "no" && addressRuleIssue(c.perm)) ||
    (holderShown &&
      (!!nameIssue(h.name) ||
        addressRuleIssue(h.res) ||
        (h.permSame === "no" && addressRuleIssue(h.perm))))
  );
}

/** Whether this accused has a value the field rules refuse. Only a person's name is checked. */
export function accusedRuleIssue(a: Accused): boolean {
  const own =
    (a.type === "individual" && !!nameIssue(a.name)) ||
    emailsRuleIssue(a.contacts) ||
    a.addresses.some((b) => addressRuleIssue(b.addr));
  if (own || a.type !== "institution") return own;
  return a.reps.some(
    (r) => !!nameIssue(r.name) || !!emailIssue(r.email) || addressRuleIssue(r.addr),
  );
}

/** Whether this witness has a value the field rules refuse. */
export function witnessRuleIssue(w: Witness): boolean {
  return (
    !!nameIssue(w.fullName) ||
    emailsRuleIssue(w.contacts) ||
    w.addresses.some((b) => addressRuleIssue(b.addr))
  );
}

/**
 * Whether the accused would pass the backend completeness check (`validate`, dristi-be
 * `filing.py`). An accused needs a name and at least one complete address with a police
 * station, and must be **reachable** — a mobile or email, or the "contacts unknown"
 * declaration (PRD ACC-6/7). An institution also needs its entity type and at least one
 * named person responsible (s.141), each with their own complete address and police station;
 * their designation is optional (ACC-15). Mobile/email are not required when the contacts are
 * declared unknown, and an accused's age is not required. No value the field rules refuse.
 */
export function accusedComplete(a: Accused): boolean {
  if (accusedRuleIssue(a)) return false;
  const declared = accusedContactUnknownDeclared(a);
  const reachable = accusedHasContact(a) || declared;
  if (a.type === "institution") {
    const named = a.reps.some((r) => r.name.trim());
    // Each person responsible needs their own complete address with a police station, and
    // their own mobile or email, or the contacts-unknown declaration (PRD ACC-16/17).
    const repsOk = a.reps
      .filter((r) => r.name.trim())
      .every(
        (r) =>
          addressBlockComplete({ addr: r.addr, police: r.police ?? "" }, true) &&
          (reachableBy(r) || declared),
      );
    return (
      !!a.name.trim() &&
      !!a.entType.trim() &&
      a.addresses.some((b) => addressBlockComplete(b, true)) &&
      named &&
      repsOk &&
      reachable
    );
  }
  return !!a.name.trim() && a.addresses.some((b) => addressBlockComplete(b, true)) && reachable;
}

/**
 * A mobile or email the backend would get. A malformed one is left out of the save
 * (`parties.ts`), so it does not count: it must not lift the "contacts unknown" declaration
 * and leave the accused with neither. An institution's number is sent as typed (it may be a
 * landline), so any number counts for one.
 */
export function accusedHasContact(a: Accused): boolean {
  return a.contacts.some((c) => reachableBy(c) || (a.type === "institution" && !!c.mobile.trim()));
}

/** The filer's no-contact declaration, which lapses once a phone or email is added. */
export function accusedContactUnknownDeclared(a: Accused): boolean {
  return !!a.contactUnknownDeclaredAt && !accusedHasContact(a);
}

/**
 * Whether a complainant's Power-of-Attorney holder is complete enough for `validate`. Only an
 * individual not appearing in person can give one; when they do (`poa === "yes"`), the holder
 * needs a name, a valid mobile, an age and a complete address (a complete permanent one too
 * when it differs) — PoA holders are in the backend's mobile/age and permanent-address roles.
 */
export function poaHolderComplete(c: Complainant): boolean {
  if (c.type !== "individual" || c.pip === "yes" || c.poa !== "yes") return true;
  const h = c.poaHolder;
  return (
    !!h.name.trim() &&
    hasValidMobile(h.mobile) &&
    hasAge(h.age) &&
    addressFilled(h.res) &&
    (h.permSame !== "no" || addressFilled(h.perm))
  );
}

/**
 * Whether the complainant would pass the backend completeness check (`validate`, dristi-be
 * `filing.py`). An **individual** needs a name, a valid mobile, an age and a complete current
 * address (a complete permanent one too when it differs). An **institution** needs its entity
 * type, name and CIN/PAN (or the skip declaration), its own complete address, and an
 * authorised representative with their own name, valid mobile, age, designation and complete
 * address. A complainant who gave Power of Attorney also needs a complete holder.
 * (Email, gender and disability are optional.) No value the field rules refuse.
 */
export function complainantComplete(c: Complainant): boolean {
  if (complainantRuleIssue(c)) return false;
  if (c.type === "institution") {
    const r = c.rep;
    const institutionOk =
      !!c.entName.trim() && !!c.entType.trim() && cinPanAnswered(c) && addressFilled(c.entAddr);
    const representativeOk =
      !!r.name.trim() &&
      hasValidMobile(r.mobile) &&
      hasAge(r.age) &&
      !!r.designation.trim() &&
      addressFilled(r.addr);
    return institutionOk && representativeOk;
  }
  return (
    !!c.name.trim() &&
    hasValidMobile(c.mobile) &&
    hasAge(c.age) &&
    addressFilled(c.res) &&
    (c.permSame !== "no" || addressFilled(c.perm)) &&
    poaHolderComplete(c)
  );
}

/* ───────────────────────────── Case details ────────────────────────── */

export function chequeComplete(c: ChequeDetails): boolean {
  return !!(c.dateOnCheque && c.amount && c.chequeNumber) && !chequeDateIssue(c);
}

/**
 * What is wrong with the date of something that has already happened, if it is after
 * today (PRD v50.21: `CHQ-1`, `CHQ-8`, `CHQ-9`, `LDN-2`, `LDN-6`, `LDN-7`). Today itself is
 * fine. The picker greys out later days, but a date can still arrive from a draft saved
 * earlier, a document read on upload or a bulk import, so the rule is checked as well.
 */
export function futureDateIssue(date: ISODate): string | undefined {
  return date && date > todayIso() ? "Cannot be in the future." : undefined;
}

/** What is wrong with the date on the cheque, if anything. */
export function chequeDateIssue(c: ChequeDetails): string | undefined {
  return futureDateIssue(c.dateOnCheque);
}

/** A cheque amount the backend would accept — a positive number (`exclusiveMinimum: 0`). */
function chequeAmountFilled(amount: string): boolean {
  const value = Number(amount.replace(/[^\d.]/g, ""));
  return Number.isFinite(value) && value > 0;
}

/**
 * Whether a cheque and its return memo would pass `validate`. The cheque leaf needs its date,
 * a positive amount, a six-digit number and the drawer's bank (IFSC, name, branch) — inherited
 * whole from the previous cheque when "same as previous". The return memo (stored with the
 * cheque) needs its presentation date, return date and reason, in order. The backend matches
 * one return memo to each cheque by ordinal, which this row-per-cheque shape already satisfies.
 */
export function chequeFullyComplete(c: ChequeDetails, index: number): boolean {
  // A cheque on the previous one's bank takes its account too (`chequeBank`).
  const inheritsBank = index > 0 && c.sameAsPrev === "yes";
  const bankOk =
    inheritsBank ||
    (IFSC_PATTERN.test(c.ifsc.trim().toUpperCase()) &&
      !!c.bankName.trim() &&
      !!c.bankBranch.trim() &&
      ACCOUNT_NUMBER_PATTERN.test(normaliseAccountNumber(c.accountNumber)));
  return (
    !!c.dateOnCheque &&
    !chequeDateIssue(c) &&
    chequeAmountFilled(c.amount) &&
    CHEQUE_NUMBER_PATTERN.test(c.chequeNumber.trim()) &&
    bankOk &&
    !!(c.presentDate && c.returnDate && c.returnReason) &&
    !chequePresentIssue(c) &&
    !chequeReturnIssue(c)
  );
}

/** Months a cheque stays valid for presentation, from the date on it. */
export const CHEQUE_VALIDITY_MONTHS = 3;

/** The last day the cheque could be presented — the day before three months run out. */
export function chequeValidUntil(c: ChequeDetails): ISODate {
  return addDays(addMonths(c.dateOnCheque, CHEQUE_VALIDITY_MONTHS), -1);
}

/**
 * What is wrong with the presentation date, if anything. The first link of the
 * limitation chain: a cheque cannot be presented in the future or before the date on it. Presentation
 * after the three-month validity is not an error — see `chequePresentedLate`.
 */
export function chequePresentIssue(c: ChequeDetails): string | undefined {
  const future = futureDateIssue(c.presentDate);
  if (future) return future;
  if (!c.presentDate || !c.dateOnCheque) return undefined;
  if (c.presentDate < c.dateOnCheque) return "Cannot be before the date on the cheque.";
  return undefined;
}

/**
 * The warning shown under the presentation date when the cheque was presented after its
 * three-month validity ran out (PRD CHQ-11). A warning, never a block: it does not count
 * against completeness, gating or preview.
 */
export function chequePresentedLate(c: ChequeDetails): string | undefined {
  if (!c.presentDate || !c.dateOnCheque || c.presentDate < c.dateOnCheque) return undefined;
  const lastDay = chequeValidUntil(c);
  if (!lastDay || c.presentDate <= lastDay) return undefined;
  return `Presented after the cheque's validity. It was valid for presentation until ${toLongDate(lastDay)}, ${CHEQUE_VALIDITY_MONTHS} months from its date. Check that S-138 still applies before filing.`;
}

/** What is wrong with the return date, if anything: it cannot be in the future or predate presentation. */
export function chequeReturnIssue(c: ChequeDetails): string | undefined {
  const future = futureDateIssue(c.returnDate);
  if (future) return future;
  if (!c.returnDate || !c.presentDate || c.returnDate >= c.presentDate) return undefined;
  return "Cannot be before the date of presentation.";
}

/**
 * What is wrong with the cheque number, if anything: it must be exactly six digits (the
 * backend enforces the same, so a longer or non-numeric value silently fails to save). An
 * empty field is "incomplete", not a format error, so it reports nothing.
 */
export function chequeNumberIssue(c: ChequeDetails): string | undefined {
  const number = c.chequeNumber.trim();
  if (!number) return undefined;
  if (!CHEQUE_NUMBER_PATTERN.test(number))
    return "Enter the six-digit cheque number (digits only).";
  return undefined;
}

/**
 * What is wrong with a typed mobile number, if anything: the backend refuses anything but
 * 10 digits starting 6–9. An empty field is "incomplete", not a format error.
 */
export function mobileIssue(value: string): string | undefined {
  const national = toNationalMobile(value);
  if (!national) return undefined;
  return isIndianMobile(national) ? undefined : mobileFieldCopy.invalid;
}

/**
 * The advocate's mobile, when the filing knows it: only when the filer is the advocate.
 * The advocate search returns no numbers, so another advocate on record has none here.
 */
export function filingAdvocateMobile(profile: UserProfile | null): string | undefined {
  return profile?.role === "ADVOCATE" && profile.mobile ? profile.mobile : undefined;
}

/**
 * A party's mobile must be their own, not the advocate's: notices, OTPs and the account
 * link all follow the number. Checked for complainants, representatives, accused and
 * witnesses, but not a PoA holder: the advocate may hold the power of attorney (issue #64),
 * so the PoA holder's field never passes `advocateMobile`. The same rule stops Continue
 * (`advocateMobileClashes`).
 */
export function advocateMobileIssue(
  value: string,
  advocateMobile: string | undefined,
): string | undefined {
  if (!advocateMobile || !sameMobile(value, advocateMobile)) return undefined;
  return mobileFieldCopy.advocates;
}

/** An "other" nature of debt needs the filer to say what the liability is (`LDN-1a`). */
export function natureDebtOtherNeeded(n: DemandNotice): boolean {
  return n.natureDebt === "other";
}

/**
 * The nature of debt as the complaint reads it: the option, and for "other" what the
 * filer wrote — "Other liability: unpaid rent". Empty when nothing is chosen.
 */
export function natureOfDebtText(n: DemandNotice | undefined): string {
  const label = NATURE_OF_DEBT.find((o) => o.value === n?.natureDebt)?.label ?? "";
  const other = n && natureDebtOtherNeeded(n) ? n.natureDebtOther.trim() : "";
  return label && other ? `${label}: ${other}` : label;
}

/**
 * Whether a demand notice would pass `validate`. Needs the nature of debt, dispatch date, mode
 * of service and payment status (and, for an "other" debt, what it was); a delivered notice its delivery date, an undelivered one its
 * return date and non-delivery reason; a part payment a positive amount. (`is_delivered` and
 * `accused_replied` are yes/no answers the form always carries.) The date-order rules are
 * checked by `noticeDispatchIssue` / `noticeServiceIssue` in `sectionComplete`.
 */
export function noticeComplete(n: DemandNotice): boolean {
  if (!(n.natureDebt && n.dispatchDate && n.modeService && n.paymentStatus)) return false;
  if (natureDebtOtherNeeded(n) && !n.natureDebtOther.trim()) return false;
  if (n.delivered === "yes") {
    if (!n.deliveryDate) return false;
  } else if (!n.returnDate || !n.nonDeliveryReason) {
    return false;
  }
  if (n.paymentStatus === "part" && !chequeAmountFilled(n.partAmount)) return false;
  return true;
}

/** Whether rich-text (HTML editor) output has any visible text, not just empty markup. */
function richTextFilled(html: string): boolean {
  return (
    html
      .replace(/<[^>]*>/g, "")
      .replace(/&(nbsp|#160|#xa0);/gi, " ")
      .trim().length > 0
  );
}

/**
 * Whether the complainant's (payee's) branch decides the court. On a Section 138 draft the
 * filer answers it; a PSS Act draft is never asked, because the court is always the
 * complainant's branch, where the transfer should have arrived (brief §6, open question Q-3).
 */
export function jurisdictionByPayee(draft: FilingDraft): boolean {
  return draft.caseType === "pss25" || draft.jurisdiction.deposited === "yes";
}

/**
 * Whether the jurisdiction & limitation section would pass `validate`. Needs the effective
 * cause-of-action and complaint-filing dates (filing not before cause), a condonation reason
 * when filed late, and the branch that grounds jurisdiction — the payee's bank (IFSC, name,
 * branch) and its police station when the payee deposited the cheque, otherwise the drawer's
 * police station. When another complaint is pending, at least one with a court and case number.
 */
export function jurisdictionComplete(draft: FilingDraft): boolean {
  const j = draft.jurisdiction;
  const lim = limitationView(draft);
  if (!lim.causeDate || !lim.filingDate || lim.causeIssue || lim.filingIssue) return false;
  if (!lim.withinLimit && !j.condonationReason.trim()) return false;
  if (jurisdictionByPayee(draft)) {
    if (
      !IFSC_PATTERN.test(j.ifsc.trim().toUpperCase()) ||
      !j.payeeBankName.trim() ||
      !j.payeeBankBranch.trim() ||
      !j.payeePolice.trim()
    ) {
      return false;
    }
  } else if (!j.drawerPolice.trim()) {
    return false;
  }
  if (
    j.otherPending === "yes" &&
    !j.otherCases.some((c) => c.court.trim() && c.caseNumber.trim())
  ) {
    return false;
  }
  return true;
}

export function witnessComplete(w: Witness): boolean {
  const named = !!(w.fullName.trim() || w.designation.trim());
  // A witness needs a name (or designation) and a complete address. The backend no longer
  // asks for a police station on a witness's address (POLICE_STATION_ROLES is accused-only
  // now); their mobile and age are optional too.
  return named && !witnessRuleIssue(w) && w.addresses.some((b) => addressFilled(b.addr));
}

/** Any detail entered for this witness. Until then the row is not a witness at all. */
export function witnessEntered(w: Witness): boolean {
  return [
    w.fullName,
    w.designation,
    w.age,
    w.prove,
    ...w.contacts.flatMap((c) => [c.mobile, c.email]),
    ...w.addresses.flatMap((b) => [...Object.values(b.addr), b.police]),
  ].some((value) => !!value.trim());
}

/** Sum of the amounts typed so far (digits only), or 0: cheques, or a PSS Act draft's failed debits. */
export function totalChequeAmount(cheques: Array<Pick<ChequeDetails, "amount">>): number {
  return cheques.reduce((sum, c) => sum + (parseInt(c.amount.replace(/[^\d]/g, ""), 10) || 0), 0);
}

/* ───────────────────────────── List of documents ───────────────────── */

export function documentsProgress(groups: DocumentGroup[]) {
  let total = 0;
  let done = 0;
  for (const g of groups) {
    for (const d of g.docs) {
      if (d.required) {
        total += 1;
        if (d.file) done += 1;
      }
    }
  }
  const remaining = total - done;
  return { total, done, remaining, pct: total ? Math.round((done / total) * 100) : 0 };
}

/* ───────────────────────────── Sign ────────────────────────────────── */

export function sameMobile(a: string, b: string): boolean {
  const da = a.replace(/\D/g, "").slice(-10);
  const db = b.replace(/\D/g, "").slice(-10);
  return da.length === 10 && da === db;
}

/**
 * Everyone who signs the complaint: each complainant (or the person acting for one), and
 * every advocate on record for them. A complainant appearing as a party in person brings
 * no advocate. Where the state asks for an oath, only the complainants' slots carry one
 * (`OTH-3`); advocates sign and nothing more.
 *
 * "You" is whoever matches the profile — by bar number for advocates, by mobile for
 * complainants — else the first advocate, else the first complainant.
 */
export function signatories(
  draft: FilingDraft,
  profile: UserProfile | null,
  /** Whether complainants record the oath — the deployment's rule unless a test says otherwise. */
  oath: boolean = signingRules().oath,
  /** Whether every advocate signs as themselves, or one per complainant (`config.ts`). */
  everyAdvocate: boolean = signingRules().everyAdvocate,
  /** Whether advocates sign at all (`FF_ADVOCATE_SIGNING`). Off: no advocate slots. */
  advocatesSign: boolean = advocateSigning(),
): { complainants: Signatory[]; advocates: Signatory[] } {
  const signedOf = (id: string): Signatory["status"] =>
    draft.sign.signed[id] ? "signed" : "pending";
  const signedWith = (id: string) => draft.sign.signed[id]?.with;

  const complainants: Signatory[] = draft.complainants.map((c, i) => {
    const n = i + 1;
    let name: string;
    let role: string;
    if (c.type === "institution") {
      const rep = c.rep.name.trim();
      name = c.entName.trim() || `Complainant ${n}`;
      role = rep ? `Complainant ${n} · via ${rep}` : `Complainant ${n} · Institution`;
    } else if (c.poa === "yes" && c.poaHolder.name.trim()) {
      name = c.poaHolder.name.trim();
      role = `Complainant ${n} · PoA holder for ${c.name.trim() || `Complainant ${n}`}`;
    } else {
      name = c.name.trim() || `Complainant ${n}`;
      role = `Complainant ${n} · Individual`;
    }
    const you = !!profile?.mobile && sameMobile(profile.mobile, c.mobile);
    return {
      id: `sig-c-${c.id}`,
      name,
      role,
      status: signedOf(`sig-c-${c.id}`),
      signedWith: signedWith(`sig-c-${c.id}`),
      you,
      // One oath per complainant record, by whoever signs for them (`OTH-3`).
      oathTaken: oath ? !!draft.sign.oaths?.[`sig-c-${c.id}`] : undefined,
    };
  });

  const myBar = profile?.barNumber.trim().toUpperCase() ?? "";

  /*
   * Where every advocate signs (Gujarat, owner 2026-10-09), each advocate on record is a
   * signatory of their own, with their own link. Elsewhere it is one slot per
   * complainant that any one of their advocates may fill: the row names the slot, and
   * the system does not know which of them will sign.
   */
  const advocates: Signatory[] = !advocatesSign
    ? []
    : everyAdvocate
      ? everyAdvocateRows(draft, myBar, signedOf, signedWith)
      : draft.complainants.flatMap((c, i) => {
          if (isPartyInPerson(c)) return [];
          const acting = advocatesForComplainant(draft.advocates, i);
          if (!acting.length) return [];
          const id = `sig-a-${c.id}`;
          const role =
            acting.length === 1
              ? "Advocate on record"
              : `Any one of ${acting.length} advocates on record`;
          const you = !!myBar && acting.some((a) => a.barNumber.trim().toUpperCase() === myBar);
          return [
            {
              id,
              name: `Advocate for Complainant ${i + 1}`,
              role,
              status: signedOf(id),
              signedWith: signedWith(id),
              you,
            },
          ];
        });

  const anyYou = [...complainants, ...advocates].some((s) => s.you);
  // With advocates not signing, an advocate or clerk at this keyboard has nothing to sign:
  // they send the links, and are never taken for the first complainant.
  const advocateOffice = profile?.role === "ADVOCATE" || profile?.role === "CLERK";
  if (!anyYou) {
    if (advocates[0]) advocates[0].you = true;
    else if (complainants[0] && (advocatesSign || !advocateOffice)) complainants[0].you = true;
  }
  return { complainants, advocates };
}

/**
 * The person filing is not on the case (`FIL-06`: the filer must be related to it). An
 * advocate is, once an advocate on record carries their bar number; a litigant or PoA
 * holder, once a complainant, their PoA holder or an institution's representative carries
 * their mobile. A clerk files for an advocate they work for, which this browser cannot
 * check, and an account it could not read is not judged: both answer false.
 */
export function filerUnrelated(draft: FilingDraft, profile: UserProfile | null): boolean {
  if (!profile) return false;
  if (profile.role === "ADVOCATE") {
    const bar = profile.barNumber.trim().toUpperCase();
    if (!bar) return false;
    return !draft.advocates.some((a) => a.barNumber.trim().toUpperCase() === bar);
  }
  if (profile.role === "LITIGANT" || profile.role === "POWER_OF_ATTORNEY") {
    if (!profile.mobile.trim()) return false;
    const mobiles = draft.complainants.flatMap((c) => [
      c.mobile,
      ...(c.poa === "yes" ? [c.poaHolder.mobile] : []),
      ...(c.type === "institution" ? [c.rep.mobile] : []),
    ]);
    return !mobiles.some((m) => !!m && sameMobile(profile.mobile, m));
  }
  return false;
}

/** One signatory per advocate on record — the Gujarat rule (`signatories`). */
function everyAdvocateRows(
  draft: FilingDraft,
  myBar: string,
  signedOf: (id: string) => Signatory["status"],
  signedWith: (id: string) => SignInstrument | undefined,
): Signatory[] {
  const represented = draft.complainants
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => !isPartyInPerson(c));
  return draft.advocates.flatMap((a, n) => {
    if (!advocateNamed(a)) return [];
    const forWhom = represented.filter(({ i }) => a.forComplainants.includes(i));
    if (!forWhom.length) return [];
    const id = `sig-a-${a.id}`;
    const names = forWhom.map(({ c, i }) => complainantLabel(c, i));
    return [
      {
        id,
        name: a.name.trim() || `Advocate ${n + 1}`,
        role: `Advocate for ${nameList(names)}`,
        status: signedOf(id),
        signedWith: signedWith(id),
        you: !!myBar && a.barNumber.trim().toUpperCase() === myBar,
      },
    ];
  });
}

/**
 * The person who records the oath for a complainant's slot, by name — it is in the words
 * they read: the complainant, their PoA holder, or the representative who answers for an
 * institution (`OTH-3`).
 */
export function oathTakerName(draft: FilingDraft, signatoryId: string, fallback = ""): string {
  const c = draft.complainants.find((x) => `sig-c-${x.id}` === signatoryId);
  if (!c) return fallback;
  if (c.type === "institution") return c.rep.name.trim() || c.entName.trim() || fallback;
  if (c.poa === "yes" && c.poaHolder.name.trim()) return c.poaHolder.name.trim();
  return c.name.trim() || fallback;
}

/**
 * Who records a complainant's oath, as a role — said beside their name wherever the oath
 * is read back, so "Rohan Shah" is not mistaken for the complainant.
 */
export function oathTakerRole(draft: FilingDraft, signatoryId: string): string {
  const c = draft.complainants.find((x) => `sig-c-${x.id}` === signatoryId);
  if (!c) return "";
  if (c.type === "institution") return "Authorised representative";
  if (c.poa === "yes") return "PoA holder";
  return "Complainant";
}

/**
 * The oaths a correction round keeps (`OTH-5`): every recorded oath carries over, except
 * the ones scrutiny flagged as an error, which are recorded again by that complainant.
 * A registration send-back flags nothing, so everything carries over.
 */
export function carryOverOaths(
  oaths: FilingDraft["sign"]["oaths"],
  flagged: readonly string[] = [],
): FilingDraft["sign"]["oaths"] {
  const drop = new Set(flagged);
  return Object.fromEntries(Object.entries(oaths).filter(([id]) => !drop.has(id)));
}

/**
 * Whether an oath was recorded in an earlier round and carried over (`SCR-14`): the
 * filing went through a correction round, and this oath predates that round's signing.
 */
export function oathCarriedOver(draft: FilingDraft, signatoryId: string): boolean {
  const from = draft.scrutinyReturn?.signingFrom;
  const oath = draft.sign.oaths[signatoryId];
  return !!from && !!oath && oath.at < from;
}

/**
 * Something is still owed by this signatory: their signature, or — a complainant, where
 * the state asks for one — the oath that goes with it.
 */
export function isOutstanding(s: Signatory): boolean {
  return s.status === "pending" || s.oathTaken === false;
}

/**
 * Every signature and every complainant's oath is in — the gate to the court fee. One
 * reading, shared by the Sign step, the dashboard queues and batch payment, so none of
 * them can open the fee earlier than the others.
 */
export function signingComplete(
  draft: FilingDraft,
  profile: UserProfile | null,
  oath: boolean = signingRules().oath,
  everyAdvocate: boolean = signingRules().everyAdvocate,
): boolean {
  const { complainants, advocates } = signatories(draft, profile, oath, everyAdvocate);
  const everyone = [...complainants, ...advocates];
  return everyone.length > 0 && !everyone.some(isOutstanding);
}

/**
 * Everyone who confirms by phone that they signed an uploaded copy.
 *
 * Deliberately not `signatories()`, which folds the advocate slots in and carries signing
 * status. This one is the phone list: one row per person who must sign and has a number
 * of their own.
 *
 * Only people who have to sign are listed. Where a PoA holder has been appointed, the
 * holder signs for the complainant and verifies for them, and the complainant does not
 * appear at all (owner, 2026-08-19).
 *
 * Each row names the person who receives the code: the complainant, their PoA holder, or
 * the authorised representative who answers for an institution.
 */
export function phoneConfirmers(draft: FilingDraft): PhoneConfirmer[] {
  const rows: PhoneConfirmer[] = [];
  draft.complainants.forEach((c, i) => {
    const n = i + 1;
    const who = c.type === "institution" ? c.entName.trim() : c.name.trim();
    const label = who || `Complainant ${n}`;

    if (c.poa === "yes") {
      // The holder signs in the complainant's place, so the complainant is not asked.
      rows.push({
        id: `poa-${c.id}`,
        name: c.poaHolder.name.trim() || `PoA holder for ${label}`,
        role: `PoA holder for ${label}`,
        mobile: c.poaHolder.mobile.trim(),
        actsFor: { capacity: "poa", name: label },
      });
    } else if (c.type === "institution") {
      // An entity cannot hold a phone; the person who answers for it does.
      rows.push({
        id: `sig-c-${c.id}`,
        name: c.rep.name.trim() || "Authorised representative",
        role: `Complainant ${n} · for ${label}`,
        mobile: c.rep.mobile.trim() || c.entPhone.trim(),
        actsFor: { capacity: "representative", name: label },
      });
    } else {
      rows.push({
        id: `sig-c-${c.id}`,
        name: label,
        role: `Complainant ${n} · Individual`,
        mobile: c.mobile.trim(),
      });
    }
  });
  return rows;
}

/** The complainant signatory slot a phone confirmer answers for — the oath is kept there. */
export function confirmerSlot(confirmerId: string): string {
  return confirmerId.replace(/^poa-/, "sig-c-");
}

/** This confirmer's phone OTP is in, against the number the draft holds for them now. */
export function phoneConfirmed(draft: FilingDraft, person: PhoneConfirmer): boolean {
  const record = draft.sign.confirmed[person.id];
  const tail = person.mobile.replace(/\D/g, "").slice(-4);
  return !!record && !!tail && record.mobileTail === tail;
}

/**
 * This confirmer is done (`SIG-05`, `OTH-3`): their OTP is in and, where the state asks
 * for an oath, so is their oath — a confirmation is not complete without it.
 */
export function confirmationComplete(
  draft: FilingDraft,
  person: PhoneConfirmer,
  oath: boolean = signingRules().oath,
): boolean {
  return phoneConfirmed(draft, person) && (!oath || !!draft.sign.oaths[confirmerSlot(person.id)]);
}

/** The person at this keyboard is this confirmer — the uploader is one of the complainants. */
export function isYourConfirmation(person: PhoneConfirmer, profile: UserProfile | null): boolean {
  return !!profile?.mobile && sameMobile(profile.mobile, person.mobile);
}

/* ───────────────────────────── Whole-draft reads ───────────────────── */

/** "Prateek vs Rajesh" style title from what has been typed so far. */
export function draftTitle(draft: FilingDraft): string {
  const c = draft.complainants[0];
  const a = draft.accused[0];
  const cName = c ? (c.type === "institution" ? c.entName : c.name).trim() : "";
  const aName = a?.name.trim() ?? "";
  if (cName && aName) return `${cName} vs ${aName}`;
  if (cName) return `${cName} vs …`;
  if (aName) return `… vs ${aName}`;
  return UNTITLED_FILING;
}

export const UNTITLED_FILING = "Untitled filing";

/** The breadcrumb's name for a draft: its parties, or which complaint it is until they are typed. */
export function draftBreadcrumbLabel(draft: FilingDraft): string {
  const title = draftTitle(draft);
  return title === UNTITLED_FILING ? caseFilingLabel(draft.caseType) : title;
}

/**
 * The sections that hold signing back, not complete yet, in walk order. The Documents
 * section is where a missing required document holds the filing (e-filing PRD §22, §14).
 */
export function incompleteSections(draft: FilingDraft): StepId[] {
  return WALK_ORDER.filter((s) => s !== "preview" && s !== "sign").filter(
    (s) => !sectionComplete(draft, s),
  );
}

/**
 * The unfinished section to go to after `current`: the next one in the walk, wrapping
 * round to the start. `null` when nothing other than `current` is left.
 */
export function nextToFix(draft: FilingDraft, current: StepId | null): StepId | null {
  const left = incompleteSections(draft).filter((s) => s !== current);
  if (left.length === 0) return null;
  const at = current ? WALK_ORDER.indexOf(current) : -1;
  return left.find((s) => WALK_ORDER.indexOf(s) > at) ?? left[0];
}

/**
 * The sections that hold Preview back, not complete yet, in walk order. The upload intake
 * is not one: it never blocks, and the Documents section is where a missing required
 * document holds the filing (e-filing PRD §22, §14).
 */
export function incompleteSections(draft: FilingDraft): StepId[] {
  return WALK_ORDER.filter((s) => s !== "upload" && s !== "preview" && s !== "sign").filter(
    (s) => !sectionComplete(draft, s),
  );
}

/**
 * The unfinished section to go to after `current`: the next one in the walk, wrapping
 * round to the start. `null` when nothing other than `current` is left.
 */
export function nextToFix(draft: FilingDraft, current: StepId | null): StepId | null {
  const left = incompleteSections(draft).filter((s) => s !== current);
  if (left.length === 0) return null;
  const at = current ? WALK_ORDER.indexOf(current) : -1;
  return left.find((s) => WALK_ORDER.indexOf(s) > at) ?? left[0];
}

/** A listed case's title: the backend's "first complainant vs first accused" when set. */
export function caseTitle(summary: CaseSummary): string {
  return summary.partyTitle ?? "Untitled filing";
}

/** Whether a section has everything it needs — drives the sidebar progress. */
export function sectionComplete(draft: FilingDraft, step: StepId): boolean {
  switch (step) {
    case "complainant":
      return draft.complainants.length > 0 && draft.complainants.every(complainantComplete);
    case "advocate":
      return (
        draft.complainants.every((c) => c.pip === "yes") ||
        // Found through the search: only that gives the id that puts them on the case.
        draft.advocates.some((a) => a.advocateId && a.barNumber.trim() && a.name.trim())
      );
    case "accused":
      return draft.accused.length > 0 && draft.accused.every(accusedComplete);
    case "cheque":
      // A PSS Act draft fills the same step with its mandate and failed debits.
      if (draft.caseType === "pss25") return mandateSectionComplete(draft);
      return draft.cheques.length > 0 && draft.cheques.every(chequeFullyComplete);
    case "demand-notice":
      return (
        draft.notices.length > 0 &&
        draft.notices.every(
          (n, i) =>
            noticeComplete(n) &&
            // A PSS Act notice's dispatch date answers to the failed debits, not the cheques.
            !(draft.caseType === "pss25"
              ? pssDispatchIssue(draft, i) || pssServiceInFuture(n)
              : noticeDispatchIssue(draft, i)) &&
            !noticeServiceIssue(n),
        )
      );
    case "jurisdiction":
      return jurisdictionComplete(draft);
    case "adr-prayer":
      // The backend requires both the final relief and the interim relief, each with real
      // text (an empty editor's `<p><br></p>` does not count).
      return richTextFilled(draft.adr.finalRelief) && richTextFilled(draft.adr.interimRelief);
    case "witnesses":
      // Optional — a witness with nothing entered is no witness — but any witness the
      // filer has started must be complete.
      return draft.witnesses.filter(witnessEntered).every(witnessComplete);
    // "upload" is the intake screen's old id, now the Documents step (`getStep`).
    case "upload":
    case "documents":
      return documentsProgress(draft.documents).remaining === 0;
    case "affidavit":
      // Composed from the case by default, so it is complete until the filer makes it their
      // own. Once they do (`affidavitProvided`), it counts only with real text in it: an empty
      // editor's `<p><br></p>` is no affidavit, and the backend's completeness check
      // (`has_visible_text`) refuses it. `sectionState` still holds the tick back until the
      // step has been opened.
      return !draft.affidavitProvided || richTextFilled(draft.affidavit);
    case "preview":
      return incompleteSections(draft).length === 0;
    case "sign":
      return draft.status === "filed";
    default:
      return false;
  }
}

/**
 * Where a section stands in the rail: `done` once it is complete and has been opened,
 * `started` once opened but not complete (or, after Preview, unfinished at all), and
 * `untouched` before anyone opens it — a section that happens to be complete by default
 * (the pre-written prayer, the optional witnesses) is not done until the person has seen
 * it.
 */
export type SectionState = "done" | "started" | "untouched";

export function sectionState(
  draft: FilingDraft,
  step: StepId,
  progress: DraftProgress,
): SectionState {
  if (step === "sign" && draft.status === "filed") return "done";
  // Preview reads everything else and is not a section to finish: beside the count of
  // what is left, an "in progress" mark on it read as one more thing to do. A tick once
  // everything is complete, otherwise no mark.
  if (step === "preview") {
    return sectionOpened(progress, step) && sectionComplete(draft, step) ? "done" : "untouched";
  }
  if (!sectionOpened(progress, step)) {
    // Once Preview has been opened, every unfinished section is part of what is left (the
    // dialog lists it), so the rail marks it in progress, not as not yet seen.
    const listedAsLeft =
      sectionOpened(progress, "preview") && incompleteSections(draft).includes(step);
    return listedAsLeft ? "started" : "untouched";
  }
  return sectionComplete(draft, step) ? "done" : "started";
}

/**
 * The sections progress is counted over: the ones that ask the person for something.
 * Left out are witnesses (optional), the affidavit (composed for them), and the preview
 * (a reading of everything else, so counting it would count twice).
 */
export const PROGRESS_STEPS: StepId[] = [
  "complainant",
  "advocate",
  "accused",
  "cheque",
  "demand-notice",
  "jurisdiction",
  "adr-prayer",
  "documents",
  "sign",
];

/** 0–100: share of the sections that ask for input which are done. */
export function draftProgress(draft: FilingDraft, progress: DraftProgress): number {
  if (draft.status === "filed") return 100;
  const done = PROGRESS_STEPS.filter((s) => sectionState(draft, s, progress) === "done").length;
  return Math.round((done / PROGRESS_STEPS.length) * 100);
}

/* ───────────────────────────── Source documents ────────────────────── */

/** The intake upload behind cheque `index` (0-based) of the given kind, if any. */
export function chequeSourceSlot(
  draft: FilingDraft,
  index: number,
  docType: "cheque-front" | "return-memo",
): IntakeSlot | undefined {
  return draft.intake.cheques[index]?.slots.find((s) => s.docType === docType);
}

/** The intake upload behind demand notice `index` (0-based) of the given kind, if any. */
export function noticeSourceSlot(
  draft: FilingDraft,
  index: number,
  docType: "demand-notice" | "dispatch-proof" | "delivery-proof" | "notice-reply",
): IntakeSlot | undefined {
  return draft.intake.notices[index]?.slots.find((s) => s.docType === docType);
}

/** The intake upload behind complainant `index` (0-based) of the given kind, if any. */
export function partySourceSlot(
  draft: FilingDraft,
  index: number,
  docType: "id-proof" | "poa" | "vakalatnama",
): IntakeSlot | undefined {
  return draft.intake.parties[index]?.slots.find((s) => s.docType === docType);
}

/* ───────────────────────────── Court fees ──────────────────────────── */

export type BilledLine = {
  key: string;
  label: string;
  /** Per-unit rate, as the schedule states it. */
  rate: number;
  /** How many units — rounds, and addresses again for the per-address lines. */
  units: number;
  /** How that unit count is arrived at, e.g. "3 addresses × 2 rounds". */
  unitNote: string;
  amount: number;
  /** What the charge is for, shown under the line on the bill. Absent when unsourced. */
  note?: string;
};

export type FeeBill = {
  /** Filing fees — what it costs to put the complaint before the court. */
  court: BilledLine[];
  /** The nominal court fee on each process the filer is prepaying. */
  process: BilledLine[];
  /** What the delivery channel charges to carry the summons — not a court fee. */
  delivery: BilledLine[];
  courtTotal: number;
  processTotal: number;
  deliveryTotal: number;
  /** Addresses summons is served at, across every accused. */
  addresses: number;
  /** `true` when the filing is past the limitation period and the extra fee applies. */
  delayed: boolean;
  /** Court fees + process fees + delivery. Nothing here is deferrable. */
  total: number;
};

/**
 * Is this filing past the limitation period, so a condonation application applies?
 * Read from the same dates the form shows — derived ones included — so the fee and the
 * warning can never disagree.
 */
export function isDelayed(draft: FilingDraft): boolean {
  const { elapsed, withinLimit } = limitationView(draft);
  return elapsed !== null && !withinLimit;
}

/** One address of one accused, as the choosing screen and the bill both need it. */
export type PlanAddress = { index: number; label: string; text: string };

/**
 * What one accused is having served, resolved — defaults applied, choices clamped.
 */
export type AccusedPlan = {
  accusedId: string;
  /** "Suresh Menon", or "Accused 2" until they are named. */
  label: string;
  /** Every address on record for this accused; summons can go to any of them. */
  addresses: PlanAddress[];
  /** The addresses summons is actually served at — never empty when any exist. */
  selected: number[];
  /** Rounds prepaid, by `PROCESS_OPTIONS` key. */
  rounds: Record<string, number>;
  /** Rounds of e-post prepaid: 1 … `rounds.summons` (`PAY-15`). */
  delivery: number;
};

/**
 * The upfront plan for every accused — the one place defaults, floors and ceilings are
 * applied, so the screen that offers the choice and the bill that prices it cannot
 * disagree.
 *
 * Three rules live here and nowhere else:
 *  - the mandatory summons round is **per accused** (`PAY-10`), so an accused can never
 *    resolve to zero rounds however the stored record drifted;
 *  - the notice default follows the Delay Condonation section as it stands *now*
 *    (`PAY-11`) — it is not frozen at draft creation;
 *  - e-post cannot exceed the summons rounds it delivers, nor fall below the mandatory
 *    first round (`PAY-15`).
 */
export function processPlan(draft: FilingDraft): AccusedPlan[] {
  const delayed = isDelayed(draft);
  const defaults = defaultProcessRounds(delayed);

  return draft.accused.map((accused, ai) => {
    const stored = draft.sign.process?.[accused.id] ?? {};

    const addresses: PlanAddress[] = accused.addresses.flatMap((block, index) => {
      const text = addressToString(block.addr);
      return text.trim() ? [{ index, label: `Address ${index + 1}`, text }] : [];
    });

    // Nothing chosen yet means every address on record, which is what the court
    // assumes; a stored choice that no longer matches the addresses is filtered, and an
    // empty result falls back rather than pricing a summons that goes nowhere.
    const onRecord = addresses.map((a) => a.index);
    const kept = (stored.addresses ?? onRecord).filter((i) => onRecord.includes(i));
    const selected = kept.length ? kept : onRecord;

    const rounds: Record<string, number> = {};
    for (const option of PROCESS_OPTIONS) {
      const raw = stored.rounds?.[option.key];
      const n = Number.isFinite(raw) ? Math.trunc(raw as number) : defaults[option.key];
      rounds[option.key] = Math.min(option.maxRounds, Math.max(option.minRounds, n ?? 0));
    }

    const deliveryRaw = Number.isFinite(stored.delivery)
      ? Math.trunc(stored.delivery as number)
      : rounds.summons;
    const delivery = Math.min(rounds.summons, Math.max(DELIVERY_MIN_ROUNDS, deliveryRaw));

    return {
      accusedId: accused.id,
      label: accusedLabel(accused, ai),
      addresses,
      selected,
      rounds,
      delivery,
    };
  });
}

/** How a line's unit count is arrived at — the multiplication, said in words, and said
 * even when a factor is 1. "₹100 × 1 address × 1 round" is longer than "₹100" and it is
 * the only version that tells you what would happen if you added an address (`PAY-13`).
 */
function unitNote(rounds: number, addresses: number | null): string {
  const parts: string[] = [];
  if (addresses !== null) {
    parts.push(addresses === 1 ? "1 address" : `${addresses} addresses`);
  }
  parts.push(rounds === 1 ? "1 round" : `${rounds} rounds`);
  return parts.join(" × ");
}

/**
 * What this filing owes, derived — never stored.
 *
 * Three groups, because the money has three sources and the filer is answerable for
 * them differently: the filing fees that decide whether the complaint is registered at
 * all, the nominal court fee on each process round prepaid, and e-post — which is the
 * post office's charge, not the court's, and the large one.
 *
 * Process and delivery are priced per accused (§19.3): each accused's own rounds, over
 * each accused's own selected addresses. Lines name the accused only when there is more
 * than one, so the ordinary single-accused bill does not repeat a name on every row.
 */
export function feeBill(draft: FilingDraft, schedule: FeeSchedule = KERALA_FEES): FeeBill {
  const delayed = isDelayed(draft);
  const advocates = draft.advocates.filter(advocateNamed).length;
  // One affidavit goes with every complaint (`draft.affidavit`).
  const affidavits = 1;

  const court: BilledLine[] = [];
  for (const l of schedule.court) {
    if (l.needsAdvocate && advocates === 0) continue;
    const units = l.per === "advocate" ? advocates : l.per === "affidavit" ? affidavits : 1;
    if (units < 1) continue;
    court.push({
      key: l.key,
      label: l.label,
      rate: l.amount,
      units,
      // Kerala's lines are charged once for the filing, so there is no multiplication to
      // explain; other schedules price some lines per advocate or per affidavit.
      unitNote:
        l.per === "advocate"
          ? units === 1
            ? "1 advocate"
            : `${units} advocates`
          : l.per === "affidavit"
            ? units === 1
              ? "1 affidavit"
              : `${units} affidavits`
            : "",
      amount: l.amount * units,
      note: l.note,
    });
  }
  if (delayed) {
    const fee = schedule.condonation;
    court.push({
      key: fee.key,
      label: fee.label,
      rate: fee.amount,
      units: 1,
      unitNote: "",
      amount: fee.amount,
      note: fee.note,
    });
  }

  const plans = processPlan(draft);
  const named = plans.length > 1;
  const process: BilledLine[] = [];
  const delivery: BilledLine[] = [];

  for (const plan of plans) {
    const addresses = Math.max(1, plan.selected.length);
    const who = named ? `${plan.label} · ` : "";

    for (const option of PROCESS_OPTIONS) {
      const n = plan.rounds[option.key] ?? 0;
      if (n < 1) continue;
      const units = option.perAddress ? n * addresses : n;
      const fee = schedule.process?.fee ?? option.fee;
      const name = schedule.process?.name;
      process.push({
        key: `${plan.accusedId}:${option.key}`,
        label: `${who}${option.label}${name ? ` (${name})` : ""}`,
        rate: fee,
        units,
        unitNote: unitNote(n, option.perAddress ? addresses : null),
        amount: fee * units,
        note: option.billNote,
      });
    }

    if (plan.delivery > 0) {
      const units = plan.delivery * addresses;
      delivery.push({
        key: `${plan.accusedId}:channel`,
        label: `${who}${CHANNEL_FEE.label}`,
        rate: CHANNEL_FEE.amount,
        units,
        unitNote: unitNote(plan.delivery, addresses),
        amount: CHANNEL_FEE.amount * units,
        // No note: CHANNEL_FEE's says the rate is a placeholder, which is ours to know,
        // not the filer's. The per-address, per-round count is on the line itself.
      });
    }
  }

  const sum = (rows: BilledLine[]) => rows.reduce((t, r) => t + r.amount, 0);
  const courtTotal = sum(court);
  const processTotal = sum(process);
  const deliveryTotal = sum(delivery);
  return {
    court,
    process,
    delivery,
    courtTotal,
    processTotal,
    deliveryTotal,
    addresses: plans.reduce((n, p) => n + Math.max(1, p.selected.length), 0),
    delayed,
    total: courtTotal + processTotal + deliveryTotal,
  };
}

/* ───────────────────────────── Limitation ──────────────────────────── */

/** Days the drawer has to pay after the demand notice reaches them. */
export const PAYMENT_WINDOW_DAYS = 15;
/**
 * The cause of action arises the day after those 15 days run out: service + 16 days
 * (PRD `JUR-9` v50.38: served 25 Oct, cause of action 10 Nov). The backend derives the
 * same date (dristi-be `CAUSE_OF_ACTION_DAYS_AFTER_SERVICE`) and replaces whatever is sent.
 */
export const CAUSE_OF_ACTION_DAYS_AFTER_SERVICE = PAYMENT_WINDOW_DAYS + 1;
/**
 * The last day to file without condonation: one calendar month after the cause of action
 * (NI Act §142(1)(b)) — the same date next month, or that month's last day when it is
 * shorter (31 January gives 28 or 29 February). The backend applies the same rule
 * (dristi-be `limitation_deadline`) and refuses a later filing without a reason.
 */
export function limitationDeadline(causeDate: ISODate): ISODate {
  return addMonths(causeDate, 1);
}
/** Days from the cheque's return within which the demand notice must be sent. */
export const NOTICE_WINDOW_DAYS = 30;

/**
 * What is wrong with notice `index`'s dispatch date, if anything (`LDN-2`): the notice
 * could have been sent for any of the cheques, so at least one must have come back on or
 * before it.
 */
export function noticeDispatchIssue(draft: FilingDraft, index: number): string | undefined {
  const dispatch = draft.notices[index]?.dispatchDate;
  const future = futureDateIssue(dispatch ?? "");
  if (future) return future;
  const returns = draft.cheques
    .map((c) => c.returnDate)
    .filter(Boolean)
    .sort();
  if (!dispatch || returns.length === 0 || returns[0] <= dispatch) return undefined;
  return returns.length === 1
    ? `Cannot be before the cheque was returned on ${toLongDate(returns[0])}.`
    : `Cannot be before every cheque was returned. The first came back on ${toLongDate(returns[0])}.`;
}

/**
 * Whether notice `index` went out more than 30 days after the return of every cheque that
 * came back before it (`LDN-2`). A warning, never a block: it does not hold the section
 * back from completing.
 */
export function noticeDispatchLate(draft: FilingDraft, index: number): boolean {
  const dispatch = draft.notices[index]?.dispatchDate;
  if (!dispatch) return false;
  const before = draft.cheques.map((c) => c.returnDate).filter((r) => r && r <= dispatch);
  if (before.length === 0) return false;
  const latest = before.sort().at(-1)!;
  const gap = daysBetween(latest, dispatch);
  return gap !== null && gap > NOTICE_WINDOW_DAYS;
}

/** What is wrong with a notice's delivery or return date, if anything: in the future, or before dispatch. */
export function noticeServiceIssue(n: DemandNotice): string | undefined {
  const served = noticeServiceDate(n);
  const future = futureDateIssue(served);
  if (future) return future;
  if (!served || !n.dispatchDate || served >= n.dispatchDate) return undefined;
  return `Cannot be before the notice was dispatched on ${toLongDate(n.dispatchDate)}.`;
}

/**
 * The date the notice started the clock — when it reached the accused, or when it came
 * back unserved. Service is deemed complete on a notice returned unclaimed, so a return
 * date counts exactly as a delivery date does.
 */
export function noticeServiceDate(n: DemandNotice): ISODate {
  return n.delivered === "no" ? n.returnDate : n.deliveryDate;
}

/**
 * When the cause of action arose on one notice: the day after the drawer's fifteen days
 * to pay ran out, sixteen days after it was served.
 *
 * The offence is complete when that window closes without payment. Empty until the notice records a service date, because a limitation date
 * guessed from nothing is worse than no date at all.
 */
export function noticeCauseDate(n: DemandNotice): ISODate {
  return addDays(noticeServiceDate(n), CAUSE_OF_ACTION_DAYS_AFTER_SERVICE);
}

/**
 * The cause of action for the whole filing — the **earliest** across the notices.
 *
 * With more than one notice there is more than one cause of action, and the complaint has
 * to be in time for the first of them; running the clock from a later one would show the
 * filing as comfortably in time while the earliest cheque was already barred.
 */
export function derivedCauseDate(draft: FilingDraft): ISODate {
  // A notice served after the filing date is a typing mistake, not a cause of action: counting
  // from it would blame the filing date, which the filer cannot change (`futureServedNotice`).
  const filing = complaintFilingDate(draft);
  const dates = draft.notices
    .filter((n) => noticeServiceDate(n) <= filing)
    .map(noticeCauseDate)
    .filter(Boolean)
    .sort();
  return dates[0] ?? "";
}

/**
 * The first demand notice recorded as delivered, or returned unserved, after the filing date
 * (today, for a draft). The limitation card names it and sends the filer to correct it.
 */
export function futureServedNotice(
  draft: FilingDraft,
): { index: number; served: ISODate } | undefined {
  const filing = complaintFilingDate(draft);
  const index = draft.notices.findIndex((n) => noticeServiceDate(n) > filing);
  return index < 0 ? undefined : { index, served: noticeServiceDate(draft.notices[index]) };
}

/** What the form shows and the sheet prints: the filer's own date, else the derived one. */
export function causeOfActionDate(draft: FilingDraft): ISODate {
  return draft.jurisdiction.causeDate || derivedCauseDate(draft);
}

/**
 * The filing date. Until the complaint is actually filed this is today — a draft left for
 * a month really is a month later, and freezing the date would hide a growing delay.
 */
export function complaintFilingDate(draft: FilingDraft): ISODate {
  if (draft.jurisdiction.filingDate) return draft.jurisdiction.filingDate;
  return draft.filedAt ? draft.filedAt.slice(0, 10) : todayIso();
}

export type LimitationView = {
  causeDate: ISODate;
  filingDate: ISODate;
  /** Whole days between the two, or null while either is unknown. */
  elapsed: number | null;
  withinLimit: boolean;
  /** Days past the one-month limit; 0 when in time. */
  overBy: number;
  /** True when the dates came from the notices rather than being typed. */
  causeDerived: boolean;
  /** The date the notices give — what a typed date is checked against. */
  derivedCause: ISODate;
  /** A typed cause date earlier than the payment window allows. */
  causeIssue?: string;
  /** A filing date before the cause of action — a complaint cannot be filed yet. */
  filingIssue?: string;
};

export function limitationView(draft: FilingDraft): LimitationView {
  const causeDate = causeOfActionDate(draft);
  const filingDate = complaintFilingDate(draft);
  const derivedCause = derivedCauseDate(draft);
  // The cause of action cannot arise before the drawer's 15 days to pay have run out.
  const causeIssue =
    draft.jurisdiction.causeDate && derivedCause && draft.jurisdiction.causeDate < derivedCause
      ? `Cannot be before ${toLongDate(derivedCause)}, ${CAUSE_OF_ACTION_DAYS_AFTER_SERVICE} days after the demand notice was served.`
      : undefined;
  const filingIssue =
    causeDate && filingDate && filingDate < causeDate
      ? `The complaint can only be filed once the cause of action arises, on ${toLongDate(causeDate)}.`
      : undefined;
  // With either date wrong there is no delay to count; the error says what is wrong.
  const elapsed = filingIssue || causeIssue ? null : daysBetween(causeDate, filingDate);
  const overBy = elapsed === null ? null : daysBetween(limitationDeadline(causeDate), filingDate);
  return {
    causeDate,
    filingDate,
    elapsed,
    withinLimit: overBy !== null && overBy <= 0,
    overBy: overBy === null ? 0 : Math.max(0, overBy),
    causeDerived: !draft.jurisdiction.causeDate && !!causeDate,
    derivedCause,
    causeIssue,
    filingIssue,
  };
}
