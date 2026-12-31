/**
 * Bridge a backend scrutiny flag to the filing form's defect target, so the existing
 * correction screen (which reads/writes the draft by `DefectTarget`) can be driven from the
 * backend's corrections instead of the sandbox tasks store.
 *
 * The backend flags fields by a court ref (`CHQ-1[0]`, `JUR-9`) — field id + 0-based
 * ordinal; this maps the ones the filing form can render to their `{step, instance, field}`.
 * A flag whose field the form has no plain control for maps to `null` and is left out of the
 * correction screen: there is no card for it, so the filer can neither correct it nor keep it
 * as filed, and the backend refuses to resubmit while a flag is unanswered (`E09022`). That is
 * the gap `FIELD_TARGET` below documents field by field. Pure, so it is tested without the form.
 */

import type { DefectTarget } from "@/lib/tasks/types";
import type { ExplainOnlyStep, TargetableStep } from "./targets";
import type { FilingDraft } from "./types";

/**
 * Backend field id → the filing form step and field key it is edited by.
 *
 * The auto-marked derived dates — cause of action (`JUR-9`) and complaint filing (`JUR-10`),
 * and the delay (`JUR-11`) — are deliberately absent: the form computes them (service + 15
 * days; today) and shows them read-only, so they are not correctable fields. The backend
 * answers a chain-marked date when its source date is answered, so leaving them out here is
 * safe for submit — the filer corrects the source date and these follow.
 *
 * `PRY-1/2/3/4` (rich text prayer and affidavit) are also absent — there is no rich-text
 * control in the correction card yet. `PRY-5` (ADR preference) is a simple three-way radio
 * and is correctable.
 */
const FIELD_TARGET: Record<string, { step: TargetableStep; field: string }> = {
  // Complainant. Mobile (`LIT-3`, verified by OTP) and party-in-person / type are not
  // correctable here (no plain field control). Permanent address, perm-same toggle, and PoA
  // toggle are now correctable.
  "LIT-4": { step: "complainant", field: "name" },
  "LIT-5": { step: "complainant", field: "age" },
  "LIT-5a": { step: "complainant", field: "gender" },
  "LIT-5b": { step: "complainant", field: "differentlyAbled" },
  "LIT-6": { step: "complainant", field: "email" },
  "LIT-7": { step: "complainant", field: "perm" },
  "LIT-8": { step: "complainant", field: "permSame" },
  "LIT-9": { step: "complainant", field: "res" },
  "LIT-10": { step: "complainant", field: "poa" },
  // PoA holder: present when the complainant has authorised an agent (c.poa === "yes").
  "LIT-11": { step: "complainant", field: "poaHolder.mobile" },
  "LIT-12": { step: "complainant", field: "poaHolder.name" },
  "LIT-13": { step: "complainant", field: "poaHolder.age" },
  "LIT-14": { step: "complainant", field: "poaHolder.perm" },
  "LIT-15": { step: "complainant", field: "poaHolder.permSame" },
  "LIT-16": { step: "complainant", field: "poaHolder.res" },
  // Institution complainant: entity details and its authorised representative.
  // LIT-18a (CIN/PAN) is skippable but the field still accepts a corrected value.
  "LIT-17": { step: "complainant", field: "entType" },
  "LIT-18": { step: "complainant", field: "entName" },
  "LIT-18a": { step: "complainant", field: "entCinPan" },
  "LIT-19": { step: "complainant", field: "entPhone" },
  "LIT-20": { step: "complainant", field: "entEmail" },
  "LIT-21": { step: "complainant", field: "entAddr" },
  "LIT-22": { step: "complainant", field: "rep.mobile" },
  "LIT-23": { step: "complainant", field: "rep.name" },
  "LIT-24": { step: "complainant", field: "rep.age" },
  "LIT-24a": { step: "complainant", field: "rep.gender" },
  "LIT-24b": { step: "complainant", field: "rep.differentlyAbled" },
  "LIT-25": { step: "complainant", field: "rep.email" },
  "LIT-25a": { step: "complainant", field: "rep.designation" },
  "LIT-26": { step: "complainant", field: "rep.addr" },
  // Accused: individual name and first contact/address; institution entity, first rep, jurisdiction.
  // ACC-5 (institution entity name) shares the same draft field as ACC-2 (individual name).
  "ACC-2": { step: "accused", field: "name" },
  "ACC-4": { step: "accused", field: "entType" },
  "ACC-5": { step: "accused", field: "name" },
  "ACC-6": { step: "accused", field: "contacts.0.mobile" },
  "ACC-7": { step: "accused", field: "contacts.0.email" },
  "ACC-8": { step: "accused", field: "addresses.0.addr" },
  "ACC-14": { step: "accused", field: "reps.0.name" },
  "ACC-15": { step: "accused", field: "reps.0.designation" },
  "ACC-16": { step: "accused", field: "reps.0.mobile" },
  "ACC-17": { step: "accused", field: "reps.0.email" },
  "ACC-18": { step: "accused", field: "reps.0.addr" },
  "ACC-24": { step: "accused", field: "jurisdiction" },
  // Witnesses.
  "WIT-1": { step: "witnesses", field: "fullName" },
  "WIT-2": { step: "witnesses", field: "age" },
  "WIT-3": { step: "witnesses", field: "prove" },
  "WIT-4": { step: "witnesses", field: "designation" },
  "WIT-5": { step: "witnesses", field: "contacts.0.mobile" },
  "WIT-6": { step: "witnesses", field: "contacts.0.email" },
  "WIT-7": { step: "witnesses", field: "addresses.0.addr" },
  "CHQ-1": { step: "cheque", field: "dateOnCheque" },
  "CHQ-3": { step: "cheque", field: "amount" },
  "CHQ-8": { step: "cheque", field: "presentDate" },
  "CHQ-9": { step: "cheque", field: "returnDate" },
  "LDN-1": { step: "demand-notice", field: "natureDebt" },
  "LDN-1a": { step: "demand-notice", field: "natureDebtOther" },
  "LDN-2": { step: "demand-notice", field: "dispatchDate" },
  "LDN-3": { step: "demand-notice", field: "modeService" },
  "LDN-4": { step: "demand-notice", field: "tracking" },
  "LDN-5": { step: "demand-notice", field: "delivered" },
  "LDN-6": { step: "demand-notice", field: "deliveryDate" },
  // LDN-7: return date when the notice was not delivered (shown only when LDN-5 = no).
  "LDN-7": { step: "demand-notice", field: "returnDate" },
  "LDN-8": { step: "demand-notice", field: "nonDeliveryReason" },
  "LDN-9": { step: "demand-notice", field: "replied" },
  "LDN-10": { step: "demand-notice", field: "paymentStatus" },
  "LDN-11": { step: "demand-notice", field: "partAmount" },
  // Jurisdiction: JUR-1..8 are user-entered fields. JUR-9/10/11 are auto-computed
  // (cause of action, filing date, delay duration) and stay explain-only.
  // JUR-7/8 (other pending cases: court name and case number) are list fields with
  // no plain single-value control — they also stay explain-only.
  "JUR-1": { step: "jurisdiction", field: "deposited" },
  "JUR-2": { step: "jurisdiction", field: "ifsc" },
  "JUR-3": { step: "jurisdiction", field: "payeeBankName" },
  "JUR-4": { step: "jurisdiction", field: "payeeBankBranch" },
  "JUR-5": { step: "jurisdiction", field: "payeePolice" },
  "JUR-6a": { step: "jurisdiction", field: "drawerPolice" },
  "JUR-6b": { step: "jurisdiction", field: "otherPending" },
  "JUR-12": { step: "jurisdiction", field: "condonationReason" },
  // ADR preference: a three-way radio (yes / no / maybe). PRY-1/2/3/4 (rich text) stay
  // explain-only until the correction card has a rich-text control.
  "PRY-5": { step: "adr-prayer", field: "adr" },
};

/** The field id and 0-based ordinal of a ref like `CHQ-1[0]`, or `null` if it is not one. */
export function parseFieldRef(ref: string): { fieldId: string; instance: number } | null {
  const match = /^([A-Z]+-\d+[a-z]?)(?:\[(\d+)\])?$/.exec(ref);
  if (!match) return null;
  return { fieldId: match[1] ?? "", instance: match[2] !== undefined ? Number(match[2]) : 0 };
}

/**
 * The filing-form target for a field flag's ref, or `null` when the form has no control for
 * it (the screen then shows that item read-only, to keep with an explanation). `label` and
 * `sectionLabel` are the officer's words, carried onto the target for the screen's breadcrumb.
 */
export function fieldTargetForRef(
  ref: string,
  label: string,
  sectionLabel: string,
): DefectTarget | null {
  const parsed = parseFieldRef(ref);
  if (!parsed) return null;
  const map = FIELD_TARGET[parsed.fieldId];
  if (!map) return null;
  return {
    kind: "field",
    step: map.step,
    instance: parsed.instance,
    field: map.field,
    label,
    sectionLabel,
  };
}

/**
 * The accused row (index into `draft.accused`) that holds the accused a flag's record index
 * names. The backend numbers every accused participant in turn (`ACC-2[1]` is the second), while
 * the form keeps one row per accused *party* — and a company is one row for everyone summoned
 * for it. So the index is walked across the rows' participants. `undefined` when it falls in a
 * company, whose name is not the plain field a person's is, or in no row at all.
 */
export function accusedRowForOrdinal(draft: FilingDraft, ordinal: number): number | undefined {
  let seen = 0;
  for (const [row, accused] of draft.accused.entries()) {
    const people = accused.caseParticipantIds?.length ?? 0;
    if (ordinal < seen + people) {
      return accused.type === "individual" && people === 1 ? row : undefined;
    }
    seen += people;
  }
  return undefined;
}

/** The step a backend section sits on, for a flag the form cannot correct. */
const SECTION_STEP: Record<string, TargetableStep | ExplainOnlyStep> = {
  LIT: "complainant",
  ADV: "advocate",
  ACC: "accused",
  CHQ: "cheque",
  LDN: "demand-notice",
  JUR: "jurisdiction",
  // The affidavit's own ref is `PRY-4`, so the step is the section's, not the ref's.
  PRY: "adr-prayer",
  AFF: "affidavit",
  WIT: "witnesses",
};

/**
 * The target for a flag the form has no control to correct. Its card can only keep the filed
 * value, with a reason — so the round can still be completed, and scrutiny reads that as a
 * contested answer. `null` for a section the screen has no step for.
 */
export function explainOnlyTargetForRef(
  ref: string,
  label: string,
  sectionId: string,
): DefectTarget | null {
  const parsed = parseFieldRef(ref);
  const step = SECTION_STEP[sectionId];
  if (!parsed || !step) return null;
  return {
    kind: "field",
    step,
    instance: parsed.instance,
    // No field of the form to point at: the backend's own id for it.
    field: parsed.fieldId,
    label,
    sectionLabel: sectionId,
    explainOnly: true,
  };
}
