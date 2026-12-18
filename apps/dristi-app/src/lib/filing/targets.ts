/**
 * Reading and writing a filing draft at the place a scrutiny defect points.
 *
 * A `DefectTarget` is `{ step, instance, field }` or `{ step, slotKey }`; this is the one
 * place that turns that into a value on the draft. Keeping it pure and in `lib/` means
 * the resolution derivation can be tested without rendering the form.
 *
 * Only the steps a defect can currently be raised against are mapped — and `FieldTarget`
 * is typed from that map, so a defect cannot be *authored* against a step the form cannot
 * show. It used to admit `accused`, `witnesses`, `advocate` and `adr-prayer`: those
 * sections have no `name=` on their fields and no `CorrectionInstance` around their
 * repeating records, so a defect pointing at one rendered no frame at all — invisible on
 * the screen, and permanently short of the submit gate. A type that admits a target the
 * form cannot render is not a contract, it is a trap.
 *
 * Widening it is deliberate work, not a keystroke: give the section's `FormField`s their
 * `name=`, wrap a repeating section's records in `CorrectionInstance` and wire
 * `useCorrectionInstanceRequest` (see `cheque-section.tsx` for the pattern), add the row
 * to `rowFor`, then list the fields here. `targets.test.ts` holds the line.
 */

import type { DefectTarget } from "@/lib/tasks/types";
import type { Address, FilingDraft, StepId } from "./types";
import type { FilingDropDowns } from "./use-drop-downs";

type Row = Record<string, unknown>;

/**
 * Every field a scrutiny defect can point at today: the step, and the keys whose
 * `FormField` carries the matching `name=`. This is the single source of truth for the
 * `FieldTarget` type, so the officer's model and the form cannot drift apart silently.
 *
 * A field listed here still has to be *on screen* to be corrected — several jurisdiction
 * fields appear only on one branch of the section's own questions. The frame follows the
 * form; it does not force a hidden field into view.
 */
export const TARGETABLE_FIELDS = {
  cheque: [
    "dateOnCheque",
    "amount",
    "chequeNumber",
    "ifsc",
    "bankName",
    "bankBranch",
    "accountNumber",
    "presentDate",
    "returnDate",
    "returnReason",
  ],
  complainant: [
    "name",
    "age",
    "email",
    "gender",
    "differentlyAbled",
    "res",
    "perm",
    "permSame",
    "poa",
    // PoA holder fields — present when the complainant has authorised an agent.
    "poaHolder.mobile",
    "poaHolder.name",
    "poaHolder.age",
    "poaHolder.permSame",
    "poaHolder.perm",
    "poaHolder.res",
    // Institution complainant entity fields — present on the institution branch.
    "entType",
    "entName",
    "entCinPan",
    "entPhone",
    "entEmail",
    "entAddr",
    // Institution rep fields — present on the institution branch.
    "rep.mobile",
    "rep.name",
    "rep.age",
    "rep.designation",
    "rep.email",
    "rep.gender",
    "rep.differentlyAbled",
    "rep.addr",
  ],
  // contacts.0 and addresses.0 are the first row in each list; ContactList and AddressBlockList
  // already give them name= in that form, so the frame can find them.
  accused: [
    "name",
    "contacts.0.mobile",
    "contacts.0.email",
    "addresses.0.addr",
    // Institution entity field — present on the institution branch.
    "entType",
    // The first summoned rep's fields — RepresentativeList gives them name=.
    "reps.0.name",
    "reps.0.designation",
    "reps.0.mobile",
    "reps.0.email",
    "reps.0.addr",
    // Per-accused jurisdiction answer.
    "jurisdiction",
  ],
  witnesses: [
    "fullName",
    "designation",
    "age",
    "prove",
    "contacts.0.mobile",
    "contacts.0.email",
    "addresses.0.addr",
  ],
  "demand-notice": [
    "natureDebt",
    "natureDebtOther",
    "dispatchDate",
    "modeService",
    "tracking",
    "delivered",
    "deliveryDate",
    "returnDate",
    "nonDeliveryReason",
    "replied",
    "paymentStatus",
    "partAmount",
  ],
  jurisdiction: [
    "deposited",
    "ifsc",
    "payeeBankName",
    "payeeBankBranch",
    "payeePolice",
    "drawerPolice",
    "otherPending",
    "causeDate",
    "filingDate",
    "condonationReason",
  ],
  // PRY-5 (ADR preference) is a plain three-way radio — correctable. PRY-1/2/3/4 are rich
  // text and the affidavit's own screen; they stay explain-only (not listed here, so they
  // fall through to `explainOnlyTargetForRef` in correction-draft.ts).
  "adr-prayer": ["adr"],
} as const satisfies Partial<Record<StepId, readonly string[]>>;

/** The steps a *field* defect may name. Document defects target the intake step. */
export type TargetableStep = keyof typeof TARGETABLE_FIELDS;

/**
 * Steps whose flags can only be kept as filed, never corrected here: their sections carry no
 * fields a defect can find (the advocate is picked from a directory; the affidavit is a rich
 * text screen of its own). A defect on one is `explainOnly`.
 *
 * `adr-prayer` is NOT here — PRY-5 (ADR preference) is correctable. PRY-1/2/3/4 (rich text)
 * are still explain-only because they are not listed in `TARGETABLE_FIELDS["adr-prayer"]`.
 */
export const EXPLAIN_ONLY_STEPS = ["advocate", "affidavit"] as const;
export type ExplainOnlyStep = (typeof EXPLAIN_ONLY_STEPS)[number];

export const TARGETABLE_STEPS = Object.keys(TARGETABLE_FIELDS) as TargetableStep[];

/** Is this a target the form can actually render a frame for? */
export function isTargetable(target: DefectTarget): boolean {
  // A document has its slot; an explain-only flag has no field to find, only its card.
  if (target.kind === "doc" || target.explainOnly) return true;
  const fields: readonly string[] | undefined = isTargetableStep(target.step)
    ? TARGETABLE_FIELDS[target.step]
    : undefined;
  return !!fields?.includes(target.field);
}

function isTargetableStep(step: string): step is TargetableStep {
  return step in TARGETABLE_FIELDS;
}

function rowFor(draft: FilingDraft, target: DefectTarget): Row | undefined {
  if (target.kind !== "field") return undefined;
  const i = target.instance ?? 0;
  switch (target.step) {
    case "cheque":
      return draft.cheques[i] as unknown as Row;
    case "complainant":
      return draft.complainants[i] as unknown as Row;
    case "accused":
      return draft.accused[i] as unknown as Row;
    case "witnesses":
      return draft.witnesses[i] as unknown as Row;
    case "demand-notice":
      return draft.notices[i] as unknown as Row;
    case "jurisdiction":
      return draft.jurisdiction as unknown as Row;
    case "adr-prayer":
      return draft.adr as unknown as Row;
    default:
      return undefined;
  }
}

/** Every intake slot on the draft, by key — cheque and notice groups, parties, supporting. */
export function intakeSlot(draft: FilingDraft, slotKey: string) {
  for (const g of [...draft.intake.cheques, ...draft.intake.notices]) {
    const hit = g.slots.find((s) => s.key === slotKey);
    if (hit) return hit;
  }
  for (const g of draft.intake.parties) {
    const hit = g.slots.find((s) => s.key === slotKey);
    if (hit) return hit;
  }
  return draft.intake.supporting.find((s) => s.key === slotKey);
}

/**
 * Read `obj` at a dot-separated path ("contacts.0.mobile", "res", "addresses.0.addr").
 * Numeric path segments traverse arrays via bracket access, which JS handles transparently.
 */
function getAtPath(obj: Row, path: string): unknown {
  const parts = path.split(".");
  let curr: unknown = obj;
  for (const part of parts) {
    if (typeof curr !== "object" || curr === null) return undefined;
    curr = (curr as Record<string, unknown>)[part];
  }
  return curr;
}

/**
 * Write `value` at a dot-separated path inside `obj`, mutating in place. No-ops when any
 * intermediate segment is missing or not an object.
 */
function setAtPath(obj: Row, path: string, value: unknown): void {
  const parts = path.split(".");
  let curr: unknown = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i]!;
    if (typeof curr !== "object" || curr === null) return;
    curr = (curr as Record<string, unknown>)[part];
  }
  const last = parts[parts.length - 1]!;
  if (typeof curr === "object" && curr !== null) {
    (curr as Record<string, unknown>)[last] = value;
  }
}

/**
 * What the filing currently holds at this target: the field's value, or — for a document
 * — the id of the file in its slot. `undefined` means the target does not resolve on this
 * draft at all.
 */
export function readTarget(draft: FilingDraft, target: DefectTarget): string | undefined {
  if (target.kind === "doc") return intakeSlot(draft, target.slotKey)?.file?.id;
  // Nothing here can be corrected, so it is always the value scrutiny saw: empty, and unchanged.
  if (target.explainOnly) return "";
  const row = rowFor(draft, target);
  if (!row) return undefined;
  const value = getAtPath(row, target.field);
  if (ADDRESS_FIELDS.has(target.field)) {
    const address = toAddress(value);
    return address ? encodeAddress(address) : undefined;
  }
  return typeof value === "string" ? value : undefined;
}

/**
 * Fields the form itself never shows raw. A suggestion that reads "185000" beside a field
 * showing "₹1,85,000" asks the advocate to compare two different notations of the same
 * number, which is exactly the comparison a defect exists to make easy.
 */
const AMOUNT_FIELDS = new Set(["amount", "claimAmount"]);

/**
 * Fields whose value is an `Address` (line, city, district, state, PIN), not a string. A
 * defect's value is one string, compared with what scrutiny saw to tell whether the filer
 * changed it, so an address travels as a canonical string (`encodeAddress`) and is parsed back
 * on write — the whole resolution model stays as it is for every other field.
 *
 * Dot-path fields (e.g. `addresses.0.addr`) are included here too — `getAtPath` reaches them,
 * and the correction frame's prefix-match covers their sub-fields.
 */
const ADDRESS_FIELDS = new Set([
  "res",
  "perm",
  "addresses.0.addr",
  "entAddr",
  "rep.addr",
  "poaHolder.res",
  "poaHolder.perm",
  "reps.0.addr",
]);
const DATE_FIELDS = new Set([
  "dateOnCheque",
  "presentDate",
  "returnDate",
  "dispatchDate",
  "deliveryDate",
  "dob",
]);

/**
 * Which control the inset's "Your corrected value" should be (brief §15.2, tier 3): the
 * same kind the flagged field uses, so a corrected date is picked and a corrected amount
 * is typed in rupees rather than both being loose text.
 */
export type TargetControlKind =
  | "amount"
  | "date"
  | "address"
  | "gender"
  | "yesno"
  | "adr"
  /** A configured drop-down: which list it takes is `targetDropDown`. */
  | "dropdown"
  | "text"
  /** Nothing to edit: the flag can only be kept as filed. */
  | "none";

const GENDER_FIELDS = new Set(["gender", "rep.gender"]);
const YESNO_FIELDS = new Set([
  "differentlyAbled",
  "permSame",
  "poa",
  "rep.differentlyAbled",
  "poaHolder.permSame",
  "jurisdiction",
  "delivered",
  "replied",
  "deposited",
  "otherPending",
]);

/** The form's drop-down fields, by step and field, and the list each one offers. */
const DROP_DOWN_FIELDS: Record<string, keyof FilingDropDowns> = {
  "cheque.returnReason": "returnReason",
  "demand-notice.natureDebt": "natureOfDebt",
  "demand-notice.modeService": "modeOfService",
  "demand-notice.nonDeliveryReason": "nonDeliveryReason",
  "demand-notice.paymentStatus": "paymentStatus",
  "complainant.entType": "complainantEntityType",
  "accused.entType": "entityType",
};

/** The drop-down list a flagged field offers, or `null` when it is not a drop-down. */
export function targetDropDown(target: DefectTarget): keyof FilingDropDowns | null {
  if (target.kind !== "field" || target.explainOnly) return null;
  return DROP_DOWN_FIELDS[`${target.step}.${target.field}`] ?? null;
}

export function targetControlKind(target: DefectTarget): TargetControlKind {
  if (target.kind !== "field") return "text";
  if (target.explainOnly || target.keepOnly) return "none";
  if (ADDRESS_FIELDS.has(target.field)) return "address";
  if (GENDER_FIELDS.has(target.field)) return "gender";
  if (YESNO_FIELDS.has(target.field)) return "yesno";
  if (target.field === "adr") return "adr";
  if (targetDropDown(target)) return "dropdown";
  if (AMOUNT_FIELDS.has(target.field)) return "amount";
  if (DATE_FIELDS.has(target.field)) return "date";
  return "text";
}

function textOf(raw: object, key: string): string {
  const value: unknown = key in raw ? Reflect.get(raw, key) : "";
  return typeof value === "string" ? value : "";
}

/** An `Address` from any object carrying its five parts, or `null` when it is not one. */
function toAddress(raw: unknown): Address | null {
  if (typeof raw !== "object" || raw === null) return null;
  return {
    line1: textOf(raw, "line1"),
    city: textOf(raw, "city"),
    district: textOf(raw, "district"),
    state: textOf(raw, "state"),
    pin: textOf(raw, "pin"),
  };
}

/**
 * An address as the one string a defect compares. The key order is fixed and nothing is
 * trimmed — it is rewritten on every keystroke, and trimming would swallow a space typed
 * between two words.
 */
export function encodeAddress(address: Address): string {
  return JSON.stringify({
    line1: address.line1,
    city: address.city,
    district: address.district,
    state: address.state,
    pin: address.pin,
  });
}

/** The address an `encodeAddress` string holds, or `null` if it holds none. */
export function decodeAddress(value: string): Address | null {
  try {
    return toAddress(JSON.parse(value));
  } catch {
    return null;
  }
}

/** Write a corrected value at this target. */
export function writeTarget(draft: FilingDraft, target: DefectTarget, value: string): void {
  if (target.kind !== "field" || target.explainOnly) return;
  const row = rowFor(draft, target);
  if (!row) return;
  if (ADDRESS_FIELDS.has(target.field)) {
    const address = decodeAddress(value);
    if (address) setAtPath(row, target.field, address);
    return;
  }
  setAtPath(row, target.field, value);
  // A corrected IFSC retires whatever the last registry lookup filled from it.
  if (target.step === "cheque" && target.field === "ifsc") row.ifscFetched = false;
}
