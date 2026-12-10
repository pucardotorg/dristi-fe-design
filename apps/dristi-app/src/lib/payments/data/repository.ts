/**
 * The payments contract: every read and write its screens may do.
 *
 * Two implementations answer it: the sandbox in the browser (`./indexeddb.ts`, design)
 * and the backend (`./http.ts`, engineering, filled in as endpoints arrive);
 * `./index.ts` picks one, and screens do not change.
 *
 * It holds the filing bill as well as payments themselves: the bill is read from the case
 * (`/cases/{id}/fees`) but exists only to be paid, and keeping it here lets the sandbox
 * raise, pay and file one bill in one place.
 *
 * Shared by both teams and only grows: add methods (each with a one-line comment on what
 * it returns) and optional fields; never rename or remove one that `http.ts` already
 * implements (the type check fails if you do). No method takes the signed-in person's
 * id: the backend knows who is asking.
 */

import type {
  CreatePaymentInput,
  Demand,
  FilingBill,
  Payment,
  PaymentProviders,
  ProviderAction,
  SandboxPaymentOutcome,
} from "../types";

export interface PaymentsRepository {
  /* The filing bill (dristi-be PR 406). */

  /** The case's filing bill as it stands, and the open demand to pay (`null` until raised). */
  getFilingBill(caseId: string, signal?: AbortSignal): Promise<FilingBill>;
  /** Raise the filing bill if the last signature did not (never raises it twice). */
  raiseFilingBill(caseId: string): Promise<void>;
  /** File a paid case for scrutiny, when payment's own notice to the case was lost. */
  fileAfterPayment(caseId: string): Promise<void>;

  /* Demands and payments (spec 0017). */

  /** One demand with its items and what is still due on each. */
  getDemand(demandId: string, signal?: AbortSignal): Promise<Demand>;
  /** The demand's payment attempts, newest first (the first page). */
  listDemandPayments(demandId: string, signal?: AbortSignal): Promise<Payment[]>;
  /** The ways to pay the payer may choose, with each one's options (banks, UPI). */
  listProviders(signal?: AbortSignal): Promise<PaymentProviders>;
  /** Start paying some of a demand's items; the payment carries the gateway form. */
  createPayment(input: CreatePaymentInput): Promise<Payment>;
  /** One payment and where it stands. */
  getPayment(paymentId: string, signal?: AbortSignal): Promise<Payment>;
  /** Ask the gateway for the outcome now, instead of waiting for the backend's poller. */
  confirmPayment(paymentId: string): Promise<Payment>;
  /** The gateway form of a payment still pending, rebuilt, to go back to the bank. */
  getPaymentAction(paymentId: string): Promise<ProviderAction | null>;

  /**
   * The sandbox's stand-in gateway page reporting what the person chose, as the
   * gateway's callback does for the backend. Sandbox-only: `http.ts` need not implement it.
   */
  settleSandboxPayment(paymentId: string, outcome: SandboxPaymentOutcome): Promise<void>;

  /**
   * Wipe the sandbox's data ("Reset sandbox data", shown only in the sandbox).
   * Sandbox-only: `http.ts` need not implement it.
   */
  clear(): Promise<void>;
}
