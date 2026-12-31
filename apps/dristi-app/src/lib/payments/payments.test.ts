import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  toCreatePaymentBody,
  toDemand,
  toFilingBill,
  toPayment,
  toPayments,
  toProviderAction,
  toProviders,
  toRebuiltAction,
} from "./payments-api";
import {
  groupBill,
  isOpen,
  isSettled,
  parsePaymentReturn,
  pendingPaymentNote,
  PENDING_PAYMENT_MAX_AGE_MS,
  readPendingPaymentNote,
  resolvePaymentReturn,
  sumAmounts,
  unpaidItemIds,
} from "./payment-flow";

const UUID = "3fa85f64-5717-4562-b3fc-2c963f66afa6";

/** `GET /cases/{id}/fees`, as PR 406 documents it. */
const FEES = {
  case_id: "case-1",
  case_status: "PENDING_PAYMENT",
  currency: "INR",
  lines: [
    {
      charge_type: "COMPLAINT_FEE",
      description: "Complaint Fee — cheques totalling ₹50000",
      quantity: "1.00",
      unit_amount: "250.00",
      amount: "250.00",
      quantity_breakdown: {},
      account_head: "",
    },
    {
      charge_type: "PROCESS_COURT_FEE",
      description: "Summons — Accused #1 (Suresh Patel)",
      quantity: "2.00",
      unit_amount: "2.00",
      amount: "4.00",
      quantity_breakdown: { addresses: 2, rounds: 1 },
      account_head: "",
    },
  ],
  total_amount: "254.00",
  already_paid: "0.00",
  amount_due: "254.00",
  problems: [],
  demand: {
    demand_id: "demand-1",
    demand_number: "DMD-2026-000001",
    status: "RAISED",
    total_amount: "254.00",
    paid_amount: "0.00",
    due_amount: "254.00",
  },
};

const PAYMENT = {
  id: "payment-1",
  payment_number: "PAY-2026-000456",
  demand_id: "demand-1",
  demand_number: "DMD-2026-000001",
  amount: "254.00",
  currency: "INR",
  status: "PENDING",
  provider: "egras",
  provider_payment_id: "DR0F9D3A6C1B2E4F5A7B",
  provider_reference: "",
  needs_reconciliation: false,
  completed_at: null,
  failure_code: "",
  failure_message: "",
  items: [],
  provider_action: {
    kind: "REDIRECT_FORM",
    url: "https://gateway.example/pay",
    method: "POST",
    form_fields: { Applicationnumber: "DR0F9D3A6C1B2E4F5A7B", TotalAmount: "254" },
    details: [],
  },
};

describe("toFilingBill", () => {
  it("reads the bill's amounts as rupees and keeps the rate × factors", () => {
    const bill = toFilingBill(FEES);
    assert.equal(bill.caseStatus, "PENDING_PAYMENT");
    assert.equal(bill.amountDue, 254);
    assert.deepEqual(bill.lines[1], {
      chargeType: "PROCESS_COURT_FEE",
      description: "Summons — Accused #1 (Suresh Patel)",
      quantity: 2,
      unitAmount: 2,
      amount: 4,
      quantityBreakdown: { addresses: 2, rounds: 1 },
    });
    assert.equal(bill.demand?.demandId, "demand-1");
    assert.equal(bill.demand?.dueAmount, 254);
  });

  it("has no demand before the bill is raised", () => {
    assert.equal(toFilingBill({ ...FEES, demand: null }).demand, null);
  });

  it("refuses a body that is not a bill", () => {
    assert.throws(() => toFilingBill({ case_id: "case-1" }));
    assert.throws(() => toFilingBill({ ...FEES, demand: { demand_id: "d", status: "SOLD" } }));
  });
});

describe("toDemand", () => {
  it("reads the items, their status and their factors", () => {
    const demand = toDemand({
      id: "demand-1",
      demand_number: "DMD-2026-000001",
      case_id: "case-1",
      status: "PARTIALLY_PAID",
      total_amount: "25.00",
      paid_amount: "12.50",
      due_amount: "12.50",
      items: [
        {
          id: "item-1",
          charge_type: "COURT_FEE",
          description: "Court Fee",
          quantity: "1.00",
          unit_amount: "12.50",
          amount: "12.50",
          due_amount: "0.00",
          status: "PAID",
          metadata: {},
        },
        {
          id: "item-2",
          charge_type: "PROCESS_COURT_FEE",
          description: "Summons",
          quantity: "2.00",
          unit_amount: "6.25",
          amount: "12.50",
          due_amount: "12.50",
          status: "UNPAID",
          metadata: { quantity_breakdown: { addresses: 2, rounds: 1 } },
        },
      ],
    });
    assert.equal(demand.caseId, "case-1");
    assert.equal(demand.items[1].quantityBreakdown.addresses, 2);
    assert.deepEqual(unpaidItemIds(demand), ["item-2"]);
  });
});

describe("toProviders", () => {
  it("reads every provider and its options", () => {
    const providers = toProviders({
      default: "egras",
      providers: [
        {
          name: "egras",
          label: "Pay online (net banking / UPI)",
          confirmation: "PROVIDER",
          options: [{ code: "0001509", label: "SBI Aggregator", group: "NET_BANKING" }],
        },
        { label: "no name, left out" },
      ],
    });
    assert.equal(providers.defaultProvider, "egras");
    assert.equal(providers.providers.length, 1);
    assert.equal(providers.providers[0].options[0].code, "0001509");
  });
});

describe("toPayment", () => {
  it("reads a new payment with the form for the gateway", () => {
    const payment = toPayment(PAYMENT);
    assert.equal(payment.status, "PENDING");
    assert.equal(payment.providerReference, null);
    assert.equal(payment.action?.url, "https://gateway.example/pay");
    assert.equal(payment.action?.method, "POST");
    assert.equal(payment.action?.fields.TotalAmount, "254");
  });

  it("reads the GRN of a paid one", () => {
    const payment = toPayment({
      ...PAYMENT,
      status: "SUCCESS",
      provider_reference: "22264784",
      completed_at: "2026-12-07T11:42:10+05:30",
      provider_action: undefined,
    });
    assert.equal(payment.providerReference, "22264784");
    assert.equal(payment.action, null);
  });

  it("reads a page of payments", () => {
    assert.equal(toPayments({ count: 1, results: [PAYMENT] })[0].id, "payment-1");
  });
});

describe("toProviderAction", () => {
  it("has nothing for the browser to do but a redirect form", () => {
    assert.equal(toProviderAction({ kind: "NONE" }), null);
    assert.equal(toProviderAction({ kind: "SHOW_INSTRUCTIONS", details: [] }), null);
    assert.equal(toProviderAction(null), null);
  });

  it("refuses a form whose fields are not text", () => {
    assert.throws(() =>
      toProviderAction({ kind: "REDIRECT_FORM", url: "https://x", form_fields: { a: 1 } }),
    );
  });

  it("reads a rebuilt action", () => {
    assert.equal(
      toRebuiltAction({ payment_id: "p", provider_action: PAYMENT.provider_action })?.kind,
      "REDIRECT_FORM",
    );
  });
});

describe("toCreatePaymentBody", () => {
  it("sends the items, the attempt's id and the bank", () => {
    assert.deepEqual(
      toCreatePaymentBody({
        demandId: "demand-1",
        demandItemIds: ["item-1"],
        clientRequestId: "attempt-1",
        provider: "egras",
        providerOptions: { bank: "0001509" },
      }),
      {
        client_request_id: "attempt-1",
        payment_mode: "ONLINE",
        demand_item_ids: ["item-1"],
        provider: "egras",
        provider_options: { bank: "0001509" },
      },
    );
  });

  it("leaves out a provider and options not chosen", () => {
    const body = toCreatePaymentBody({
      demandId: "d",
      demandItemIds: ["i"],
      clientRequestId: "a",
      providerOptions: {},
    });
    assert.equal("provider" in body, false);
    assert.equal("provider_options" in body, false);
  });
});

describe("groupBill", () => {
  it("puts process charges apart from court fees", () => {
    const { court, process } = groupBill(toFilingBill(FEES).lines);
    assert.deepEqual(
      court.map((l) => l.chargeType),
      ["COMPLAINT_FEE"],
    );
    assert.deepEqual(
      process.map((l) => l.chargeType),
      ["PROCESS_COURT_FEE"],
    );
  });

  it("adds up to paise", () => {
    assert.equal(sumAmounts([{ amount: 12.5 }, { amount: 0.1 }, { amount: 0.2 }]), 12.8);
  });
});

describe("parsePaymentReturn", () => {
  it("reads the payment and the hint", () => {
    assert.deepEqual(parsePaymentReturn(new URLSearchParams(`payment_id=${UUID}&status=PENDING`)), {
      paymentId: UUID,
      statusHint: "PENDING",
    });
  });

  it("names no payment without a valid id, or for a batch", () => {
    assert.equal(parsePaymentReturn(new URLSearchParams("payment_id=nope")), null);
    assert.equal(parsePaymentReturn(new URLSearchParams(`batch_id=${UUID}`)), null);
  });
});

describe("the pending payment note", () => {
  const SAVED = new Date("2026-12-08T10:00:00.000Z");
  const later = (ms: number) => new Date(SAVED.getTime() + ms);
  const OTHER = "9b2c1d3e-4f50-4a61-8b72-c3d4e5f60718";

  it("names the payment noted before leaving", () => {
    assert.equal(readPendingPaymentNote(pendingPaymentNote(UUID, SAVED), later(60_000)), UUID);
  });

  it("is ignored once stale, from the future, unreadable or naming no payment", () => {
    const note = pendingPaymentNote(UUID, SAVED);
    assert.equal(readPendingPaymentNote(note, later(PENDING_PAYMENT_MAX_AGE_MS + 1)), null);
    assert.equal(readPendingPaymentNote(note, later(-1)), null);
    assert.equal(readPendingPaymentNote(null, SAVED), null);
    assert.equal(readPendingPaymentNote("not json", SAVED), null);
    assert.equal(readPendingPaymentNote('"text"', SAVED), null);
    assert.equal(readPendingPaymentNote(pendingPaymentNote("nope", SAVED), SAVED), null);
    assert.equal(readPendingPaymentNote(JSON.stringify({ paymentId: UUID }), SAVED), null);
  });

  it("is used when the redirect names no payment", () => {
    const note = pendingPaymentNote(UUID, SAVED);
    assert.deepEqual(resolvePaymentReturn(new URLSearchParams("status=UNKNOWN"), note, SAVED), {
      paymentId: UUID,
      statusHint: "UNKNOWN",
    });
  });

  it("gives way to the payment the redirect names", () => {
    const note = pendingPaymentNote(OTHER, SAVED);
    const params = new URLSearchParams(`payment_id=${UUID}&status=SUCCESS`);
    assert.equal(resolvePaymentReturn(params, note, SAVED)?.paymentId, UUID);
  });

  it("names nothing with neither", () => {
    assert.equal(resolvePaymentReturn(new URLSearchParams("status=UNKNOWN"), null, SAVED), null);
  });
});

describe("payment status", () => {
  it("is settled only once the gateway has answered for good", () => {
    assert.equal(isSettled("SUCCESS"), true);
    assert.equal(isSettled("FAILED"), true);
    assert.equal(isSettled("PENDING"), false);
    assert.equal(isOpen("INITIATED"), true);
    assert.equal(isOpen("CANCELLED"), false);
  });
});
