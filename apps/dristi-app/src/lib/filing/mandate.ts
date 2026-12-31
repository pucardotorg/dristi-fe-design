/**
 * Rules for the PSS Act's Mandate & failed debit screen (brief §4) and the parts of the
 * demand notice that check against the failed debits (§5). Pure, so the screens, the
 * sections rail and the tests agree on what is complete and what is wrong.
 *
 * Issues come back as codes, not sentences: the screen turns each into its message.
 */

import { addDays, daysBetween, todayIso } from "./format";
import { IFSC_PATTERN } from "./patterns";
import { S25_SAFE_REASONS } from "./options";
import type { DemandNotice, FailedDebit, FilingDraft, ISODate, Mandate } from "./types";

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

/* ─────────────────────────── The demand notice (brief §5) ─────────────────────────── */

/** Days from the bank telling the complainant within which the demand notice must go out. */
export const PSS_NOTICE_WINDOW_DAYS = 30;

/** What is wrong with a PSS Act notice's dispatch date. */
export type DispatchIssue =
  { kind: "future" } | { kind: "beforeDishonour"; firstDishonour: ISODate; severalDebits: boolean };

/**
 * `LDN-2`: not in the future, and at least one failed debit dishonoured on or before it.
 * A notice is not tied to one debit, so any of them will do.
 */
export function pssDispatchIssue(
  draft: FilingDraft,
  index: number,
  today: ISODate = todayIso(),
): DispatchIssue | undefined {
  const dispatch = draft.notices[index]?.dispatchDate;
  if (!dispatch) return undefined;
  if (inFuture(dispatch, today)) return { kind: "future" };
  const dishonours = draft.debits
    .map((d) => d.dishonourDate)
    .filter(Boolean)
    .sort();
  if (dishonours.length === 0 || dishonours[0] <= dispatch) return undefined;
  return {
    kind: "beforeDishonour",
    firstDishonour: dishonours[0],
    severalDebits: dishonours.length > 1,
  };
}

/**
 * `LDN-2`'s warning: the notice went out more than 30 days after the bank told the
 * complainant of every failed debit dishonoured on or before it. A warning, never a block.
 * A debit with no "bank informed" date yet is left out of the count.
 */
export function pssDispatchLate(draft: FilingDraft, index: number): boolean {
  const dispatch = draft.notices[index]?.dispatchDate;
  if (!dispatch) return false;
  const latest = latestInformed(draft, dispatch);
  if (!latest) return false;
  const gap = daysBetween(latest, dispatch);
  return gap !== null && gap > PSS_NOTICE_WINDOW_DAYS;
}

/**
 * The last day notice `index` could go out without the warning: 30 days from the bank
 * telling the complainant. Counted from the same debits the warning looks at; before a
 * dispatch date is entered, from every debit. Undefined while no debit has that date.
 */
export function pssNoticeDeadline(draft: FilingDraft, index: number): ISODate | undefined {
  const latest = latestInformed(draft, draft.notices[index]?.dispatchDate ?? "");
  return latest ? addDays(latest, PSS_NOTICE_WINDOW_DAYS) : undefined;
}

/**
 * `LDN-6` / `LDN-7`: the date the notice was delivered, or returned undelivered, cannot be
 * after today. "Not before dispatch" is the shared `noticeServiceIssue`.
 */
export function pssServiceInFuture(n: DemandNotice, today: ISODate = todayIso()): boolean {
  return inFuture(n.delivered === "no" ? n.returnDate : n.deliveryDate, today);
}

/** The latest "bank informed" date among debits dishonoured on or before `dispatch` (all, when empty). */
function latestInformed(draft: FilingDraft, dispatch: ISODate): ISODate | undefined {
  return draft.debits
    .filter((d) => d.informedDate && d.dishonourDate && (!dispatch || d.dishonourDate <= dispatch))
    .map((d) => d.informedDate)
    .sort()
    .at(-1);
}

/** The screen as a whole, for the sections rail. */
export function mandateSectionComplete(draft: FilingDraft, today: ISODate = todayIso()): boolean {
  return (
    mandateComplete(draft.mandate, today) &&
    draft.debits.length > 0 &&
    draft.debits.every((d) => debitComplete(d, draft.mandate, today))
  );
}
