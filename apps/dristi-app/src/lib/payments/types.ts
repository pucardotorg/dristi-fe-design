/**
 * Payments as the screens see them: the filing bill, the demand behind it, the ways to
 * pay, and one payment attempt (dristi-be spec 0017, with the filing bill of PR 406).
 * Amounts are rupees as numbers; the backend sends them as strings ("12.50").
 */

/** A demand's state, derived by the backend from its items. */
export type DemandStatus = "RAISED" | "PARTIALLY_PAID" | "PAID" | "CANCELLED";

export type DemandItemStatus = "UNPAID" | "PAID" | "CANCELLED";

/** One collection attempt. Only `SUCCESS` means the money is in. */
export type PaymentStatus = "INITIATED" | "PENDING" | "SUCCESS" | "FAILED" | "CANCELLED";

/** The factors behind a line's quantity, such as `{ addresses: 2, rounds: 1 }`. */
export type QuantityBreakdown = Record<string, number>;

/** One line of the filing bill, as rate × factors. */
export type BillLine = {
  chargeType: string;
  description: string;
  quantity: number;
  unitAmount: number;
  amount: number;
  quantityBreakdown: QuantityBreakdown;
};

/** Something that keeps a line off the bill, on the part of the filing it concerns. */
export type BillProblem = { field: string; message: string };

/** The filing bill's open demand: what is actually payable. */
export type FilingDemand = {
  demandId: string;
  demandNumber: string;
  status: DemandStatus;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
};

/**
 * `GET /cases/{id}/fees`: the bill worked out now (`lines`, `amountDue`) and the demand
 * raised for it. Payment goes by `demand`; the lines can differ from it when a fee rule
 * changed after the bill was raised.
 */
export type FilingBill = {
  caseId: string;
  /** The backend case status: `PENDING_PAYMENT` while the bill is open. */
  caseStatus: string;
  currency: string;
  lines: BillLine[];
  totalAmount: number;
  alreadyPaid: number;
  amountDue: number;
  problems: BillProblem[];
  /** `null` until the bill is raised (at the last signature, or `raiseFilingBill`). */
  demand: FilingDemand | null;
};

/** One payable line of a demand, as raised. */
export type DemandItem = {
  id: string;
  chargeType: string;
  description: string;
  quantity: number;
  unitAmount: number;
  amount: number;
  dueAmount: number;
  status: DemandItemStatus;
  quantityBreakdown: QuantityBreakdown;
};

export type Demand = {
  id: string;
  demandNumber: string;
  caseId: string | null;
  status: DemandStatus;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  items: DemandItem[];
};

/** A choice a provider offers, such as a bank or UPI. `code` goes back opaque. */
export type PaymentOption = { code: string; label: string; group: string };

/**
 * A way to pay. `confirmation` is `PROVIDER` when the gateway confirms the payment
 * (online), `ATTESTED` when court staff record it (the counter).
 */
export type PaymentProvider = {
  name: string;
  label: string;
  confirmation: string;
  options: PaymentOption[];
};

export type PaymentProviders = { defaultProvider: string; providers: PaymentProvider[] };

/** Where to send the browser to pay: a form posted to the gateway, as it came. */
export type ProviderAction = {
  kind: string;
  url: string;
  method: "POST" | "GET";
  fields: Record<string, string>;
};

export type Payment = {
  id: string;
  /** Dristi's own number, `PAY-2026-000456`. */
  paymentNumber: string;
  demandId: string;
  demandNumber: string;
  amount: number;
  status: PaymentStatus;
  provider: string;
  /** The gateway's receipt once paid: e-GRAS's GRN. */
  providerReference: string | null;
  /** Money may have moved without a credit: court staff have to look at it. */
  needsReconciliation: boolean;
  completedAt: string | null;
  failureCode: string | null;
  /** Safe to show the payer. */
  failureMessage: string | null;
  /** Present on a newly created payment that the browser must take to the gateway. */
  action: ProviderAction | null;
};

export type CreatePaymentInput = {
  demandId: string;
  demandItemIds: string[];
  /** One id per collection attempt: a retried request returns the same payment. */
  clientRequestId: string;
  /** The provider's `name`; the backend's default when left out. */
  provider?: string;
  /** Opaque choices from the provider's options, such as `{ bank: "0001509" }`. */
  providerOptions?: Record<string, string>;
};

/** What the sandbox's stand-in gateway page reports. */
export type SandboxPaymentOutcome = "success" | "failure" | "pending";
