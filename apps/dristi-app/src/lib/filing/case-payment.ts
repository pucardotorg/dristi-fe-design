/**
 * Paying a case filing's bill online (e-GRAS), end to end, as the calls the screens make:
 *
 *   - `loadCaseBill`, when "Continue to pay fees" opens the pay dialog: reads the bill the
 *     backend raised at the last signature (raising it if that failed), its demand and any
 *     payment still open at the bank.
 *   - `startCasePayment`, on "Pay": creates the payment for every unpaid item and returns
 *     the form to post to the gateway. `resumeCasePayment` returns it again for a payment
 *     left open at the bank.
 *   - `finishCasePayment`, on the landing route the gateway returns to: asks for the
 *     outcome until it settles, makes sure a paid case is filed, and says which draft to
 *     go back to.
 *
 * The backend files the case when the bill is paid (PR 406). The landing route is told
 * only the payment; the case is found from its demand, the draft from the case.
 *
 * Only online payment is offered: pay at the counter (spec 0032) comes later. The payer
 * picks no bank and no provider: the backend uses its defaults (e-GRAS, and the bank set
 * in `EGRAS_DEFAULT_BANK`), so neither is sent.
 */

import { isApiError } from "@/lib/api";
import { isNotIntegratedError } from "@/lib/data/source";
import { getRepository as getPaymentsRepository } from "@/lib/payments/data";
import type { PaymentsRepository } from "@/lib/payments/data/repository";
import { providerForm, type ProviderForm } from "@/lib/esign/esign-flow";
import {
  isOpen,
  isSettled,
  MAX_POLLS,
  newClientRequestId,
  pollDelayMs,
  unpaidItemIds,
} from "@/lib/payments/payment-flow";
import type { BillProblem, Demand, FilingBill, Payment } from "@/lib/payments/types";

import { draftForCase, wait } from "./case-esign";
import type { FilingDraft } from "./types";

/** The case status while its filing bill is open. */
const PENDING_PAYMENT = "PENDING_PAYMENT";
/** Statuses before the bill exists: the complaint is still being drafted or signed. */
const BEFORE_PAYMENT = new Set(["DRAFT_IN_PROGRESS", "PENDING_SIGN"]);

/** The payment calls a filing makes; the screens' default is the feature's repository. */
type Payments = Pick<
  PaymentsRepository,
  | "getFilingBill"
  | "raiseFilingBill"
  | "fileAfterPayment"
  | "getDemand"
  | "listDemandPayments"
  | "createPayment"
  | "getPayment"
  | "confirmPayment"
  | "getPaymentAction"
>;

type Deps = { payments?: Payments };

/** What the pay dialog shows. */
export type CaseBill =
  | {
      kind: "bill";
      bill: FilingBill;
      demand: Demand;
      /** A payment still open at the bank: pay it, not a second one. */
      openPayment: Payment | null;
      /** The latest attempt, when it failed: the dialog says why. */
      lastFailure: Payment | null;
    }
  /**
   * Paid already, or nothing was due: the case is filed. `payment` is the successful one,
   * for its receipt, when the bill had a demand.
   */
  | { kind: "filed"; payment: Payment | null }
  /**
   * Paid, but the case could not be filed yet (the backend refused, such as scrutiny not set
   * up). The money is in; opening the window again tries filing again.
   */
  | { kind: "paid"; payment: Payment | null }
  /** The backend has not reached payment yet (signatures still outstanding there). */
  | { kind: "not-ready"; caseStatus: string }
  /** The bill cannot be drawn until these parts of the filing are put right. */
  | { kind: "problems"; problems: BillProblem[] };

/** The bill is past paying (or not yet at it): nothing to show but where it stands. */
function settled(bill: FilingBill): "filed" | "not-ready" | null {
  if (bill.demand?.status === "PAID") return "filed";
  if (bill.caseStatus === PENDING_PAYMENT) return null;
  return BEFORE_PAYMENT.has(bill.caseStatus) ? "not-ready" : "filed";
}

async function settledBill(
  payments: Payments,
  bill: FilingBill,
  signal?: AbortSignal,
): Promise<CaseBill | null> {
  const where = settled(bill);
  if (where === null) return null;
  if (where === "not-ready") return { kind: "not-ready", caseStatus: bill.caseStatus };
  let filed = true;
  // Paid, but the case never heard: file it, as the backend's own notice would.
  if (bill.caseStatus === PENDING_PAYMENT) {
    try {
      await payments.fileAfterPayment(bill.caseId);
    } catch (error) {
      if (signal?.aborted) throw error;
      // The payment stands whatever filing says: show it as received, not as a failed bill.
      console.warn("[payments] couldn't file the paid case", bill.caseId, error);
      filed = false;
    }
  }
  const attempts = bill.demand
    ? await payments.listDemandPayments(bill.demand.demandId, signal)
    : [];
  const payment = attempts.find((p) => p.status === "SUCCESS") ?? null;
  return filed ? { kind: "filed", payment } : { kind: "paid", payment };
}

/** Everything the pay dialog needs for one case. */
export async function loadCaseBill(
  caseId: string,
  signal?: AbortSignal,
  { payments = getPaymentsRepository() }: Deps = {},
): Promise<CaseBill> {
  let bill = await payments.getFilingBill(caseId, signal);
  const early = await settledBill(payments, bill, signal);
  if (early) return early;

  if (!bill.demand) {
    if (bill.problems.length > 0) return { kind: "problems", problems: bill.problems };
    // The last signature did not raise it (the fee rules could not be read then).
    await payments.raiseFilingBill(caseId);
    bill = await payments.getFilingBill(caseId, signal);
    const after = await settledBill(payments, bill, signal);
    if (after) return after;
    if (!bill.demand) {
      return bill.problems.length > 0
        ? { kind: "problems", problems: bill.problems }
        : { kind: "not-ready", caseStatus: bill.caseStatus };
    }
  }

  const demandId = bill.demand.demandId;
  const [demand, attempts] = await Promise.all([
    payments.getDemand(demandId, signal),
    payments.listDemandPayments(demandId, signal),
  ]);
  const latest = attempts[0] ?? null;
  return {
    kind: "bill",
    bill,
    demand,
    openPayment: attempts.find((p) => isOpen(p.status)) ?? null,
    lastFailure: latest?.status === "FAILED" ? latest : null,
  };
}

export type PaymentStart =
  | { kind: "redirect"; form: ProviderForm; payment: Payment }
  /** The backend has no gateway set up: the payment waits for court staff. */
  | { kind: "no-gateway"; payment: Payment }
  /** The gateway's address could not be trusted with the form. */
  | { kind: "bad-gateway" };

function toStart(payment: Payment): PaymentStart {
  if (!payment.action) return { kind: "no-gateway", payment };
  const form = providerForm(payment.action);
  return form ? { kind: "redirect", form, payment } : { kind: "bad-gateway" };
}

/** Pay every unpaid item of the demand, through the backend's default provider and bank. */
export async function startCasePayment(
  demand: Demand,
  { payments = getPaymentsRepository() }: Deps = {},
): Promise<PaymentStart> {
  const payment = await payments.createPayment({
    demandId: demand.id,
    demandItemIds: unpaidItemIds(demand),
    clientRequestId: newClientRequestId(),
  });
  return toStart(payment);
}

/** Go back to the bank for a payment left open there. */
export async function resumeCasePayment(
  payment: Payment,
  { payments = getPaymentsRepository() }: Deps = {},
): Promise<PaymentStart> {
  const action = await payments.getPaymentAction(payment.id);
  return toStart({ ...payment, action });
}

/**
 * Ask the backend to check an open payment with the gateway now, for "Check again". Reading
 * the bill only shows what the backend already knows; a payment whose result never reached
 * it (a cancel at the bank, a reply it could not read) stays open until something asks.
 * A refusal (asked a moment ago, not this person's) changes nothing: the bill read next says
 * where the payment stands.
 */
export async function recheckCasePayment(
  paymentId: string,
  { payments = getPaymentsRepository() }: Deps = {},
): Promise<void> {
  try {
    await payments.confirmPayment(paymentId);
  } catch {
    // The bill read next answers either way.
  }
}

/**
 * Record a paid bill on the local draft, which the filings list and the filed record read.
 * The receipt shown is the gateway's (e-GRAS's GRN), else Dristi's payment number. The
 * case file number stays empty: the backend does not assign one yet, and what to show
 * there is still to be decided.
 */
export function markDraftPaid(draft: FilingDraft, payment: Payment | null, now: string): void {
  const at = payment?.completedAt ?? now;
  draft.sign.paid = true;
  draft.sign.paidAt = at;
  draft.sign.paidAmount = payment?.amount ?? null;
  draft.sign.paymentRef = payment ? (payment.providerReference ?? payment.paymentNumber) : null;
  draft.sign.caseFileNumber = null;
  draft.status = "filed";
  draft.filedAt = at;
}

/** One payment, as Sign reads it on the way back from the landing route. */
export function readCasePayment(
  paymentId: string,
  { payments = getPaymentsRepository() }: Deps = {},
): Promise<Payment> {
  return payments.getPayment(paymentId);
}

/** Why "Pay" did not reach the bank, as the pay dialog words it. */
export type PayProblem =
  /** Payments are not connected to the backend yet. */
  | "not-connected"
  /** No answer from the server. */
  | "unreachable"
  /** The bill changed under the dialog: paid, or a payment opened elsewhere. Reload it. */
  | "bill-changed"
  /** The gateway cannot be reached right now: try again later. */
  | "gateway-down"
  /** The gateway refused to start this payment (configuration, amount). */
  | "gateway-refused"
  | "other";

const BILL_CHANGED = ["E06001", "E06002", "E06005", "E06009"];

export function payProblem(error: unknown): PayProblem {
  if (isNotIntegratedError(error)) return "not-connected";
  if (!isApiError(error)) return "other";
  if (error.kind === "network" || error.kind === "timeout") return "unreachable";
  if (BILL_CHANGED.some((code) => error.hasCode(code))) return "bill-changed";
  if (error.hasCode("E06015")) return "gateway-down";
  if (error.hasCode("E06014")) return "gateway-refused";
  return "other";
}

export type PaymentFinish = {
  /** Settled or not: still `PENDING` when the bank has not answered in time. */
  payment: Payment;
  /** The local draft to go back to, when this browser holds it. */
  draftId: string | null;
};

/** Ask for the payment until it settles, or give up after `MAX_POLLS`. */
async function settledPayment(
  payments: Payments,
  paymentId: string,
  signal: AbortSignal,
): Promise<Payment> {
  let latest = await payments.getPayment(paymentId, signal);
  for (let n = 0; !isSettled(latest.status) && n < MAX_POLLS; n += 1) {
    await wait(pollDelayMs(n), signal);
    latest = await payments.getPayment(paymentId, signal);
  }
  return latest;
}

/**
 * Finish the payment the browser came back from: ask the gateway once, wait for the
 * outcome and, when it is paid, make sure the case is filed (the backend does that
 * itself; this covers a notice it lost). The redirect's own status is never trusted.
 */
export async function finishCasePayment(
  paymentId: string,
  signal: AbortSignal,
  {
    payments = getPaymentsRepository(),
    findDraft = draftForCase,
  }: Deps & { findDraft?: typeof draftForCase } = {},
): Promise<PaymentFinish> {
  try {
    await payments.confirmPayment(paymentId);
  } catch (error) {
    // Throttled, or someone else's attempt: the poll below still answers.
    if (signal.aborted) throw error;
  }
  const payment = await settledPayment(payments, paymentId, signal);
  const demand = await payments.getDemand(payment.demandId, signal);
  const caseId = demand.caseId ?? "";
  const draftId = caseId ? ((await findDraft(caseId))?.id ?? null) : null;

  if (payment.status === "SUCCESS" && caseId) {
    try {
      const bill = await payments.getFilingBill(caseId, signal);
      if (bill.caseStatus === PENDING_PAYMENT && bill.demand?.status === "PAID") {
        await payments.fileAfterPayment(caseId);
      }
    } catch (error) {
      // The money is in either way; the backend's own notice files the case.
      if (signal.aborted) throw error;
    }
  }
  return { payment, draftId };
}
