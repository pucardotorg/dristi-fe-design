/**
 * Rules for the PSS Act's Mandate & failed debit screen (brief §4). Pure, so the screen,
 * the sections rail and the tests agree on what is complete and what is wrong.
 *
 * Issues come back as codes, not sentences: the screen turns each into its message.
 */

import { todayIso } from "./format";
import { IFSC_PATTERN } from "./lookups";
import { S25_SAFE_REASONS } from "./options";
import type { FailedDebit, FilingDraft, ISODate, Mandate } from "./types";

/** What can be wrong with one of the screen's dates or the amount. */
export type DebitIssue =
  "notPositive" | "future" | "beforeMandate" | "beforePresented" | "beforeDishonour";

export type DebitIssues = Partial<
  Record<"amount" | "presentDate" | "dishonourDate" | "informedDate", DebitIssue>
>;

/** A past event cannot be dated after today (brief v1.7). */
function inFuture(date: ISODate, today: ISODate): boolean {
  return !!date && date > today;
}

function positiveAmount(amount: string): boolean {
  const value = Number(amount.replace(/[^\d.]/g, ""));
  return Number.isFinite(value) && value > 0;
}

/** `MND-3`: the date of mandate only has to be in the past. */
export function mandateDateIssue(m: Mandate, today: ISODate = todayIso()): "future" | undefined {
  return inFuture(m.date, today) ? "future" : undefined;
}

/**
 * `DBT-1`…`DBT-4`. Each date follows the one before it in the debit's life: presented on
 * or after the mandate, dishonoured on or after presentation, the bank's word on or after
 * the dishonour. An empty field is incomplete, not wrong, so it reports nothing.
 */
export function debitIssues(d: FailedDebit, m: Mandate, today: ISODate = todayIso()): DebitIssues {
  const issues: DebitIssues = {};
  if (d.amount.trim() && !positiveAmount(d.amount)) issues.amount = "notPositive";

  if (inFuture(d.presentDate, today)) issues.presentDate = "future";
  else if (d.presentDate && m.date && d.presentDate < m.date) issues.presentDate = "beforeMandate";

  if (inFuture(d.dishonourDate, today)) issues.dishonourDate = "future";
  else if (d.dishonourDate && d.presentDate && d.dishonourDate < d.presentDate)
    issues.dishonourDate = "beforePresented";

  if (inFuture(d.informedDate, today)) issues.informedDate = "future";
  else if (d.informedDate && d.dishonourDate && d.informedDate < d.dishonourDate)
    issues.informedDate = "beforeDishonour";

  return issues;
}

/** Every required mandate field filled and nothing wrong with it. UMRN and loan number are optional. */
export function mandateComplete(m: Mandate, today: ISODate = todayIso()): boolean {
  const answered = m.filed === "yes" || (m.filed === "no" && !!m.notFiledReason.trim());
  return (
    !!m.type &&
    !!m.date &&
    IFSC_PATTERN.test(m.ifsc) &&
    !!m.bankName.trim() &&
    !!m.bankBranch.trim() &&
    !!m.accountNumber.trim() &&
    answered &&
    !mandateDateIssue(m, today)
  );
}

/** Every required debit field filled and nothing wrong with it. The transaction number is optional. */
export function debitComplete(d: FailedDebit, m: Mandate, today: ISODate = todayIso()): boolean {
  return (
    positiveAmount(d.amount) &&
    !!d.presentDate &&
    !!d.dishonourDate &&
    !!d.informedDate &&
    !!d.returnReason &&
    Object.keys(debitIssues(d, m, today)).length === 0
  );
}

/** `DBT-5`: a reason other than an insufficient balance or exceeded arrangement gets a warning. */
export function debitReasonNeedsCheck(d: FailedDebit): boolean {
  return !!d.returnReason && !S25_SAFE_REASONS.has(d.returnReason);
}

/** The screen as a whole, for the sections rail. */
export function mandateSectionComplete(draft: FilingDraft, today: ISODate = todayIso()): boolean {
  return (
    mandateComplete(draft.mandate, today) &&
    draft.debits.length > 0 &&
    draft.debits.every((d) => debitComplete(d, draft.mandate, today))
  );
}
