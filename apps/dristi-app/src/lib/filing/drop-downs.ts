/**
 * The filing form's drop-downs, as the backend's configuration lists them.
 *
 * The backend keeps each drop-down's options in public configuration (`DROP_DOWN_CONFIG`):
 * `{code: label}` in display order, the codes equal to the enum it validates against. The
 * form keeps its own value for each option (`"funds-insufficient"` for `FUNDS_INSUFFICIENT`),
 * which is what a draft stores, and maps it to the backend's code to save
 * (`RETURN_REASON_VALUE` and the like in `options.ts`). So an option here takes the
 * backend's order and label, and the form's value for its code.
 *
 * The form's own lists stand in until the backend's arrive, and whenever they can't be read:
 * the backend keeps its lists equal to its enums, so both offer the same choices. A code the
 * form has no value for is left out (a draft could not keep it).
 *
 * Pure, so it is tested without rendering.
 */

import {
  ACCUSED_ENTITY_TYPES,
  ENTITY_TYPE_CODES,
  MODE_OF_SERVICE,
  MODE_OF_SERVICE_VALUE,
  NATURE_OF_DEBT,
  NATURE_OF_DEBT_VALUE,
  NON_DELIVERY_REASON_CODES,
  NON_DELIVERY_REASONS,
  PAYMENT_STATUS,
  PAYMENT_STATUS_VALUE,
  RETURN_REASON_VALUE,
  RETURN_REASONS,
  type Option,
} from "./options";
import type { DropDownEntry, DropDownLists, DropDownName } from "./types";

/** Each drop-down's own options and the backend code of each option's value. */
const FORM_LISTS: Record<DropDownName, { options: Option[]; codes: Record<string, string> }> = {
  entityType: { options: ACCUSED_ENTITY_TYPES, codes: ENTITY_TYPE_CODES },
  returnReason: { options: RETURN_REASONS, codes: RETURN_REASON_VALUE },
  natureOfDebt: { options: NATURE_OF_DEBT, codes: NATURE_OF_DEBT_VALUE },
  modeOfService: { options: MODE_OF_SERVICE, codes: MODE_OF_SERVICE_VALUE },
  nonDeliveryReason: { options: NON_DELIVERY_REASONS, codes: NON_DELIVERY_REASON_CODES },
  paymentStatus: { options: PAYMENT_STATUS, codes: PAYMENT_STATUS_VALUE },
};

/** A drop-down's options: the backend's order and labels, the form's values. */
export function dropDownOptions(name: DropDownName, entries?: DropDownEntry[]): Option[] {
  const { options, codes } = FORM_LISTS[name];
  if (!entries?.length) return options;
  const valueOf = new Map(Object.entries(codes).map(([value, code]) => [code, value]));
  const fromBackend = entries.flatMap(({ code, label }) => {
    const value = valueOf.get(code);
    return value ? [{ value, label }] : [];
  });
  return fromBackend.length ? fromBackend : options;
}

/** One drop-down's own list in the backend's codes. */
export function builtInEntries(name: DropDownName): DropDownEntry[] {
  const { options, codes } = FORM_LISTS[name];
  return options.flatMap((o) => (codes[o.value] ? [{ code: codes[o.value], label: o.label }] : []));
}

/** Every drop-down's own list in the backend's codes: what the backend's configuration seeds. */
export function builtInDropDowns(names: readonly DropDownName[]): DropDownLists {
  return Object.fromEntries(names.map((name) => [name, builtInEntries(name)]));
}

/** A complainant's legal form: every entity type but "Other entity", as the form asks it. */
export function complainantEntityTypes(entityTypes: Option[]): Option[] {
  return entityTypes.filter((o) => o.value !== "other");
}
