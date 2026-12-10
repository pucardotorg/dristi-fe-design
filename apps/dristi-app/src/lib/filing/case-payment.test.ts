import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { PaymentsRepository } from "@/lib/payments/data/repository";
import type {
  Demand,
  FilingBill,
  FilingDemand,
  Payment,
  PaymentProviders,
} from "@/lib/payments/types";

import type { FilingDraft } from "./types";

import { ApiError } from "@/lib/api";
import { NotIntegratedError } from "@/lib/data/source";

import {
  finishCasePayment,
  loadCaseBill,
  markDraftPaid,
  payProblem,
  recheckCasePayment,
  resumeCasePayment,
  startCasePayment,
} from "./case-payment";

const OPEN_DEMAND: FilingDemand = {
  demandId: "demand-1",
  demandNumber: "DMD-1",
  status: "RAISED",
  totalAmount: 254,
  paidAmount: 0,
  dueAmount: 254,
};

const BILL: FilingBill = {
  caseId: "case-1",
  caseStatus: "PENDING_PAYMENT",
  currency: "INR",
  lines: [],
  totalAmount: 254,
  alreadyPaid: 0,
  amountDue: 254,
  problems: [],
  demand: OPEN_DEMAND,
};

/** Paid, while the case is still pending payment: the backend's notice was lost. */
const PAID_BILL: FilingBill = { ...BILL, demand: { ...OPEN_DEMAND, status: "PAID" } };

/** The draft lookup's answer: only the id is read. */
const DRAFT = { id: "draft-1" } as FilingDraft; // safe: finishCasePayment reads only `id`

const DEMAND: Demand = {
  id: "demand-1",
  demandNumber: "DMD-1",
  caseId: "case-1",
  status: "RAISED",
  totalAmount: 254,
  paidAmount: 0,
  dueAmount: 254,
  items: [item("item-1", "UNPAID"), item("item-2", "PAID"), item("item-3", "UNPAID")],
};

function item(id: string, status: "UNPAID" | "PAID"): Demand["items"][number] {
  return {
    id,
    chargeType: "COURT_FEE",
    description: id,
    quantity: 1,
    unitAmount: 1,
    amount: 1,
    dueAmount: status === "PAID" ? 0 : 1,
    status,
    quantityBreakdown: {},
  };
}

const PROVIDERS: PaymentProviders = {
  defaultProvider: "egras",
  providers: [
    { name: "offline", label: "Counter", confirmation: "ATTESTED", options: [] },
    {
      name: "egras",
      label: "Online",
      confirmation: "PROVIDER",
      options: [
        { code: "0001509", label: "SBI", group: "NET_BANKING" },
        { code: "0300103", label: "Canara", group: "NET_BANKING" },
      ],
    },
  ],
};

function payment(status: Payment["status"], extra: Partial<Payment> = {}): Payment {
  return {
    id: `p-${status}`,
    paymentNumber: "PAY-1",
    demandId: "demand-1",
    demandNumber: "DMD-1",
    amount: 2,
    status,
    provider: "egras",
    providerReference: status === "SUCCESS" ? "22264784" : null,
    needsReconciliation: false,
    completedAt: null,
    failureCode: null,
    failureMessage: null,
    action: null,
    ...extra,
  };
}

type Calls = string[];

/** A repository that answers from the given bills in turn and records what it was asked. */
function fake(
  bills: FilingBill[],
  overrides: Partial<PaymentsRepository> = {},
): { repo: PaymentsRepository; calls: Calls } {
  const calls: Calls = [];
  let n = 0;
  const repo: PaymentsRepository = {
    async getFilingBill() {
      calls.push("getFilingBill");
      return bills[Math.min(n++, bills.length - 1)];
    },
    async raiseFilingBill() {
      calls.push("raiseFilingBill");
    },
    async fileAfterPayment() {
      calls.push("fileAfterPayment");
    },
    async getDemand() {
      return DEMAND;
    },
    async listDemandPayments() {
      return [];
    },
    async listProviders() {
      return PROVIDERS;
    },
    async createPayment(input) {
      calls.push(`createPayment ${input.demandItemIds.join(",")} ${input.providerOptions?.bank}`);
      return payment("PENDING", {
        action: {
          kind: "REDIRECT_FORM",
          url: "https://gw.example/pay",
          method: "POST",
          fields: {},
        },
      });
    },
    async getPayment() {
      return payment("SUCCESS");
    },
    async confirmPayment() {
      calls.push("confirmPayment");
      return payment("SUCCESS");
    },
    async getPaymentAction() {
      return { kind: "REDIRECT_FORM", url: "/payments/sandbox", method: "GET", fields: {} };
    },
    async settleSandboxPayment() {},
    async clear() {},
    ...overrides,
  };
  return { repo, calls };
}

describe("loadCaseBill", () => {
  it("returns the bill, its demand and the last failed attempt", async () => {
    const { repo } = fake([BILL], {
      async listDemandPayments() {
        return [payment("FAILED"), payment("SUCCESS")];
      },
    });
    const result = await loadCaseBill("case-1", undefined, { payments: repo });
    assert.equal(result.kind, "bill");
    if (result.kind !== "bill") return;
    assert.equal(result.demand.id, "demand-1");
    assert.equal(result.openPayment, null);
    assert.equal(result.lastFailure?.status, "FAILED");
  });

  it("finds a payment still open at the bank", async () => {
    const { repo } = fake([BILL], {
      async listDemandPayments() {
        return [payment("PENDING")];
      },
    });
    const result = await loadCaseBill("case-1", undefined, { payments: repo });
    assert.equal(result.kind === "bill" && result.openPayment?.status, "PENDING");
  });

  it("raises the bill when the last signature did not", async () => {
    const { repo, calls } = fake([{ ...BILL, demand: null }, BILL]);
    const result = await loadCaseBill("case-1", undefined, { payments: repo });
    assert.equal(result.kind, "bill");
    assert.deepEqual(calls, ["getFilingBill", "raiseFilingBill", "getFilingBill"]);
  });

  it("reads a case with nothing due as filed", async () => {
    const { repo } = fake([
      { ...BILL, demand: null },
      { ...BILL, demand: null, caseStatus: "UNDER_SCRUTINY" },
    ]);
    assert.deepEqual(await loadCaseBill("case-1", undefined, { payments: repo }), {
      kind: "filed",
      payment: null,
    });
  });

  it("files a paid bill the case never heard about", async () => {
    const { repo, calls } = fake([PAID_BILL]);
    assert.deepEqual(await loadCaseBill("case-1", undefined, { payments: repo }), {
      kind: "filed",
      payment: null,
    });
    assert.ok(calls.includes("fileAfterPayment"));
  });

  it("shows a paid bill as paid when filing it is refused", async () => {
    const { repo } = fake([PAID_BILL], {
      async fileAfterPayment() {
        throw new Error("503 E09019");
      },
      async listDemandPayments() {
        return [payment("SUCCESS")];
      },
    });
    const result = await loadCaseBill("case-1", undefined, { payments: repo });
    assert.equal(result.kind, "paid");
    assert.equal(result.kind === "paid" && result.payment?.providerReference, "22264784");
  });

  it("says a case still being signed is not ready", async () => {
    const { repo } = fake([{ ...BILL, caseStatus: "PENDING_SIGN", demand: null }]);
    assert.deepEqual(await loadCaseBill("case-1", undefined, { payments: repo }), {
      kind: "not-ready",
      caseStatus: "PENDING_SIGN",
    });
  });

  it("passes on what keeps the bill from being drawn", async () => {
    const problems = [{ field: "accused", message: "Add an address" }];
    const { repo } = fake([{ ...BILL, demand: null, problems }]);
    assert.deepEqual(await loadCaseBill("case-1", undefined, { payments: repo }), {
      kind: "problems",
      problems,
    });
  });
});

describe("startCasePayment", () => {
  it("pays every unpaid item, sends no bank, and returns the gateway form", async () => {
    const { repo, calls } = fake([BILL]);
    const start = await startCasePayment(DEMAND, { payments: repo });
    assert.equal(start.kind, "redirect");
    assert.deepEqual(calls, ["createPayment item-1,item-3 undefined"]);
  });

  it("refuses a gateway address that is not https", async () => {
    const { repo } = fake([BILL], {
      async createPayment() {
        return payment("PENDING", {
          action: { kind: "REDIRECT_FORM", url: "http://gw.example", method: "POST", fields: {} },
        });
      },
    });
    assert.deepEqual(await startCasePayment(DEMAND, { payments: repo }), {
      kind: "bad-gateway",
    });
  });

  it("says so when the backend has no gateway", async () => {
    const { repo } = fake([BILL], {
      async createPayment() {
        return payment("INITIATED");
      },
    });
    const start = await startCasePayment(DEMAND, { payments: repo });
    assert.equal(start.kind, "no-gateway");
  });

  it("goes back to the bank for an open payment", async () => {
    const { repo } = fake([BILL]);
    const start = await resumeCasePayment(payment("PENDING"), { payments: repo });
    assert.equal(start.kind === "redirect" && start.form.action, "/payments/sandbox");
  });
});

describe("finishCasePayment", () => {
  it("confirms, finds the draft, and files a paid case the backend has not moved on", async () => {
    const { repo, calls } = fake([PAID_BILL]);
    const result = await finishCasePayment("p-SUCCESS", new AbortController().signal, {
      payments: repo,
      findDraft: async () => DRAFT,
    });
    assert.equal(result.payment.status, "SUCCESS");
    assert.equal(result.draftId, "draft-1");
    assert.deepEqual(calls, ["confirmPayment", "getFilingBill", "fileAfterPayment"]);
  });

  it("leaves a failed payment's case alone", async () => {
    const { repo, calls } = fake([BILL], {
      async getPayment() {
        return payment("FAILED", { failureMessage: "Declined" });
      },
    });
    const result = await finishCasePayment("p-FAILED", new AbortController().signal, {
      payments: repo,
      findDraft: async () => null,
    });
    assert.equal(result.payment.status, "FAILED");
    assert.equal(result.draftId, null);
    assert.deepEqual(calls, ["confirmPayment"]);
  });

  it("still answers when the confirm is refused", async () => {
    const { repo } = fake([BILL], {
      async confirmPayment() {
        throw new Error("429");
      },
    });
    const result = await finishCasePayment("p", new AbortController().signal, {
      payments: repo,
      findDraft: async () => null,
    });
    assert.equal(result.payment.status, "SUCCESS");
  });
});

describe("recheckCasePayment", () => {
  it("asks the backend to check with the gateway", async () => {
    const { repo, calls } = fake([BILL]);
    await recheckCasePayment("p", { payments: repo });
    assert.deepEqual(calls, ["confirmPayment"]);
  });

  it("does not fail when the check is refused", async () => {
    const { repo } = fake([BILL], {
      async confirmPayment() {
        throw new Error("429");
      },
    });
    await recheckCasePayment("p", { payments: repo });
  });
});

describe("loadCaseBill on a paid bill", () => {
  it("brings back the successful payment, for its receipt", async () => {
    const { repo } = fake([{ ...PAID_BILL, caseStatus: "UNDER_SCRUTINY" }], {
      async listDemandPayments() {
        return [payment("FAILED"), payment("SUCCESS")];
      },
    });
    const result = await loadCaseBill("case-1", undefined, { payments: repo });
    assert.equal(result.kind === "filed" && result.payment?.providerReference, "22264784");
  });
});

describe("markDraftPaid", () => {
  it("records the GRN, the amount and the filing, and leaves the case number empty", () => {
    const draft = {
      status: "draft",
      filedAt: null,
      sign: { paid: false, paidAt: null, paidAmount: null, paymentRef: null, caseFileNumber: "x" },
    } as unknown as FilingDraft; // safe: markDraftPaid touches only these fields
    markDraftPaid(draft, payment("SUCCESS", { completedAt: "2026-12-07T10:00:00Z" }), "now");
    assert.equal(draft.status, "filed");
    assert.equal(draft.filedAt, "2026-12-07T10:00:00Z");
    assert.equal(draft.sign.paymentRef, "22264784");
    assert.equal(draft.sign.paidAmount, 2);
    assert.equal(draft.sign.caseFileNumber, null);
  });

  it("falls back to Dristi's payment number without a GRN", () => {
    const draft = { status: "draft", filedAt: null, sign: {} } as unknown as FilingDraft; // safe: as above
    markDraftPaid(draft, payment("SUCCESS", { providerReference: null }), "now");
    assert.equal(draft.sign.paymentRef, "PAY-1");
    assert.equal(draft.filedAt, "now");
  });
});

describe("payProblem", () => {
  const http = (code: string, status = 409) =>
    new ApiError({ kind: "http", status, message: "x", code });

  it("tells a changed bill from a gateway that is down or refused", () => {
    assert.equal(payProblem(http("E06005")), "bill-changed");
    assert.equal(payProblem(http("E06002")), "bill-changed");
    assert.equal(payProblem(http("E06015", 503)), "gateway-down");
    assert.equal(payProblem(http("E06014", 422)), "gateway-refused");
    assert.equal(payProblem(http("E99999", 500)), "other");
  });

  it("says not connected and unreachable as themselves", () => {
    assert.equal(payProblem(new NotIntegratedError("payments.createPayment")), "not-connected");
    assert.equal(payProblem(new ApiError({ kind: "network", message: "x" })), "unreachable");
  });
});
