/**
 * What the filing's typed fields accept. Number fields keep only digits, up to their
 * length, as they are typed; names, places, streets and emails are told what is wrong
 * under the field instead, since a stray character there is usually a typo to look at
 * rather than one to drop without saying.
 *
 * Letters are any script's (`\p{L}` and its marks `\p{M}`): names and places are often
 * written in Malayalam, Hindi or another language.
 */

import { isValidEmail } from "@/lib/cases/witnesses";

/** An age in years: at most three digits. */
export const AGE_DIGITS = 3;
/** An Indian PIN code. */
export const PIN_DIGITS = 6;
/** The cheque number printed on the cheque's first set of digits. */
export const CHEQUE_NUMBER_DIGITS = 6;
/** The longest bank account number the backend takes (`CHQ-7a`: 9 to 18 digits). */
export const ACCOUNT_NUMBER_MAX_DIGITS = 18;

/** The digits of what was typed or pasted, cut to `max`. */
export function digitsOnly(value: string, max: number): string {
  return value.replace(/\D/g, "").slice(0, max);
}

/** A person's name: letters, spaces and `.`, `'` and `-`. */
const NAME = /^[\p{L}\p{M}\s.'-]*$/u;
/** A city, town or district: letters, spaces and `.`, `,`, `'`, `-` and brackets. */
const PLACE = /^[\p{L}\p{M}\s.,'()-]*$/u;
/** An address line: letters, digits, spaces and `,` `.` `/` `-` `#`, plus `'`, `&` and brackets. */
const STREET = /^[\p{L}\p{M}\p{N}\s,./#'&()-]*$/u;

/** Why a typed value is refused, for the field's error; `undefined` when it is fine. */
export type FieldRuleIssue = "name" | "place" | "street" | "email";

export function nameIssue(value: string): FieldRuleIssue | undefined {
  return NAME.test(value) ? undefined : "name";
}

export function placeIssue(value: string): FieldRuleIssue | undefined {
  return PLACE.test(value) ? undefined : "place";
}

export function streetIssue(value: string): FieldRuleIssue | undefined {
  return STREET.test(value) ? undefined : "street";
}

/** An email that cannot be one. Empty is not wrong: the field is optional. */
export function emailIssue(value: string): FieldRuleIssue | undefined {
  return value.trim() && !isValidEmail(value) ? "email" : undefined;
}

/** An email the backend would take, or `undefined` to leave it out of a save. */
export function sendableEmail(value: string): string | undefined {
  const email = value.trim();
  return email && !emailIssue(email) ? email : undefined;
}
