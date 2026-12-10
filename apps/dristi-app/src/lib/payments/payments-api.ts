/**
 * The backend's payment shapes (dristi-be spec 0017 §12, spec 0021 §8.1) and their
 * translation into the app's types. Kept apart from `data/http.ts` so the translation is
 * tested without a network. Amounts arrive as strings and leave as numbers.
 */

import type {
  BillLine,
  BillProblem,
  CreatePaymentInput,
  Demand,
  DemandItem,
  DemandItemStatus,
  DemandStatus,
  FilingBill,
  FilingDemand,
  Payment,
  PaymentOption,
  PaymentProvider,
  PaymentProviders,
  PaymentStatus,
  ProviderAction,
  QuantityBreakdown,
} from "./types";

/** `POST /payments/demands/{id}/payments/` request body. */
export type CreatePaymentBody = {
  client_request_id: string;
  payment_mode: "ONLINE";
  demand_item_ids: string[];
  provider?: string;
  provider_options?: Record<string, string>;
};

const DEMAND_STATUSES: readonly DemandStatus[] = ["RAISED", "PARTIALLY_PAID", "PAID", "CANCELLED"];
const ITEM_STATUSES: readonly DemandItemStatus[] = ["UNPAID", "PAID", "CANCELLED"];
const PAYMENT_STATUSES: readonly PaymentStatus[] = [
  "INITIATED",
  "PENDING",
  "SUCCESS",
  "FAILED",
  "CANCELLED",
];

function unexpected(what: string): Error {
  return new Error(`Unexpected ${what} response from the payment service.`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const text = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

/** A decimal string ("12.50") or number as rupees; anything else is 0. */
function amount(value: unknown): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : 0;
}

function oneOf<T extends string>(values: readonly T[], value: unknown): T | null {
  return values.find((v) => v === value) ?? null;
}

/** The integer factors behind a quantity; anything that is not one is left out. */
function breakdown(value: unknown): QuantityBreakdown {
  if (!isRecord(value)) return {};
  const out: QuantityBreakdown = {};
  for (const [name, n] of Object.entries(value)) if (typeof n === "number") out[name] = n;
  return out;
}

function toBillLine(value: unknown): BillLine | null {
  if (!isRecord(value)) return null;
  return {
    chargeType: text(value.charge_type) ?? "",
    description: text(value.description) ?? "",
    quantity: amount(value.quantity),
    unitAmount: amount(value.unit_amount),
    amount: amount(value.amount),
    quantityBreakdown: breakdown(value.quantity_breakdown),
  };
}

function toProblem(value: unknown): BillProblem | null {
  if (!isRecord(value)) return null;
  const message = text(value.message);
  return message ? { field: text(value.field) ?? "", message } : null;
}

function toFilingDemand(value: unknown): FilingDemand | null {
  if (!isRecord(value)) return null;
  const demandId = text(value.demand_id);
  const status = oneOf(DEMAND_STATUSES, value.status);
  if (!demandId || !status) throw unexpected("filing bill");
  return {
    demandId,
    demandNumber: text(value.demand_number) ?? "",
    status,
    totalAmount: amount(value.total_amount),
    paidAmount: amount(value.paid_amount),
    dueAmount: amount(value.due_amount),
  };
}

const present = <T>(value: T | null): value is T => value !== null;

/** `GET /cases/{id}/fees`. */
export function toFilingBill(body: unknown): FilingBill {
  if (!isRecord(body) || !Array.isArray(body.lines)) throw unexpected("filing bill");
  const caseId = text(body.case_id);
  const caseStatus = text(body.case_status);
  if (!caseId || !caseStatus) throw unexpected("filing bill");
  return {
    caseId,
    caseStatus,
    currency: text(body.currency) ?? "INR",
    lines: body.lines.map(toBillLine).filter(present),
    totalAmount: amount(body.total_amount),
    alreadyPaid: amount(body.already_paid),
    amountDue: amount(body.amount_due),
    problems: Array.isArray(body.problems) ? body.problems.map(toProblem).filter(present) : [],
    demand: toFilingDemand(body.demand),
  };
}

function toDemandItem(value: unknown): DemandItem | null {
  if (!isRecord(value)) return null;
  const id = text(value.id);
  const status = oneOf(ITEM_STATUSES, value.status);
  if (!id || !status) return null;
  const metadata = isRecord(value.metadata) ? value.metadata : {};
  return {
    id,
    chargeType: text(value.charge_type) ?? "",
    description: text(value.description) ?? "",
    quantity: amount(value.quantity),
    unitAmount: amount(value.unit_amount),
    amount: amount(value.amount),
    dueAmount: amount(value.due_amount),
    status,
    quantityBreakdown: breakdown(metadata.quantity_breakdown),
  };
}

/** `GET /payments/demands/{id}/`. */
export function toDemand(body: unknown): Demand {
  if (!isRecord(body) || !Array.isArray(body.items)) throw unexpected("demand");
  const id = text(body.id);
  const status = oneOf(DEMAND_STATUSES, body.status);
  if (!id || !status) throw unexpected("demand");
  return {
    id,
    demandNumber: text(body.demand_number) ?? "",
    caseId: text(body.case_id),
    status,
    totalAmount: amount(body.total_amount),
    paidAmount: amount(body.paid_amount),
    dueAmount: amount(body.due_amount),
    items: body.items.map(toDemandItem).filter(present),
  };
}

function toOption(value: unknown): PaymentOption | null {
  if (!isRecord(value)) return null;
  const code = text(value.code);
  return code ? { code, label: text(value.label) ?? code, group: text(value.group) ?? "" } : null;
}

function toProvider(value: unknown): PaymentProvider | null {
  if (!isRecord(value)) return null;
  const name = text(value.name);
  if (!name) return null;
  return {
    name,
    label: text(value.label) ?? name,
    confirmation: text(value.confirmation) ?? "",
    options: Array.isArray(value.options) ? value.options.map(toOption).filter(present) : [],
  };
}

/** `GET /payments/providers/`. */
export function toProviders(body: unknown): PaymentProviders {
  if (!isRecord(body) || !Array.isArray(body.providers)) throw unexpected("providers");
  return {
    defaultProvider: typeof body.default === "string" ? body.default : "",
    providers: body.providers.map(toProvider).filter(present),
  };
}

/**
 * A gateway form, or `null` when there is nothing for the browser to do (`NONE`, no
 * provider configured, or counter instructions, which this app does not show yet).
 */
export function toProviderAction(value: unknown): ProviderAction | null {
  if (!isRecord(value) || value.kind !== "REDIRECT_FORM") return null;
  const url = text(value.url);
  const fields = value.form_fields;
  if (!url || !isRecord(fields)) throw unexpected("payment action");
  const entries: Record<string, string> = {};
  for (const [name, field] of Object.entries(fields)) {
    if (typeof field !== "string") throw unexpected("payment action");
    entries[name] = field;
  }
  return {
    kind: "REDIRECT_FORM",
    url,
    // Spec 0017 posts the form; anything else the backend names is read as that.
    method: String(value.method ?? "").toUpperCase() === "GET" ? "GET" : "POST",
    fields: entries,
  };
}

/** A payment from any payments endpoint; `provider_action` only on a new one. */
export function toPayment(body: unknown): Payment {
  if (!isRecord(body)) throw unexpected("payment");
  const id = text(body.id);
  const status = oneOf(PAYMENT_STATUSES, body.status);
  const demandId = text(body.demand_id);
  if (!id || !status || !demandId) throw unexpected("payment");
  return {
    id,
    paymentNumber: text(body.payment_number) ?? "",
    demandId,
    demandNumber: text(body.demand_number) ?? "",
    amount: amount(body.amount),
    status,
    provider: text(body.provider) ?? "",
    providerReference: text(body.provider_reference),
    needsReconciliation: body.needs_reconciliation === true,
    completedAt: text(body.completed_at),
    failureCode: text(body.failure_code),
    failureMessage: text(body.failure_message),
    action: toProviderAction(body.provider_action),
  };
}

/** `GET /payments/demands/{id}/payments/`: a page, newest first. */
export function toPayments(body: unknown): Payment[] {
  const rows = isRecord(body) && Array.isArray(body.results) ? body.results : null;
  if (!rows) throw unexpected("payments");
  return rows.map(toPayment);
}

/** `GET /payments/payments/{id}/action/`: the pending payment's gateway form, rebuilt. */
export function toRebuiltAction(body: unknown): ProviderAction | null {
  if (!isRecord(body)) throw unexpected("payment action");
  return toProviderAction(body.provider_action);
}

export function toCreatePaymentBody(input: CreatePaymentInput): CreatePaymentBody {
  const body: CreatePaymentBody = {
    client_request_id: input.clientRequestId,
    payment_mode: "ONLINE",
    demand_item_ids: input.demandItemIds,
  };
  if (input.provider) body.provider = input.provider;
  if (input.providerOptions && Object.keys(input.providerOptions).length > 0) {
    body.provider_options = input.providerOptions;
  }
  return body;
}
