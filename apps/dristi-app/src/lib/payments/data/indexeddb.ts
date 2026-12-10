/**
 * The payments sandbox: answers the contract from IndexedDB in this browser. Design
 * owns this file.
 *
 * It stands in for the backend and the gateway (e-GRAS) together. The filing bill is a
 * fixed Kerala-shaped demo bill, the same for every case: the sandbox does not work fees
 * out from the case. `raiseFilingBill` raises it as one demand, as the last signature does
 * on the backend. `createPayment` sends the browser to the app's own stand-in gateway page
 * (`/payments/sandbox`) instead of the bank; that page reports the person's choice through
 * `settleSandboxPayment`, as the gateway's callback does for the backend, and sends the
 * browser to the same landing route the backend redirects to.
 *
 * Checks what the backend checks (spec 0017 §6.3): items unpaid and on the demand, no
 * second open payment for the same items, a replayed `clientRequestId` returns the same
 * payment, and a bank, when one is sent, must be one of the options offered (none sent
 * means the default bank, as on the backend).
 *
 * Bills, demands and payments survive a page reload, as the round trip through the
 * gateway page needs. "Reset sandbox data" clears them.
 */

import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from "idb";

import { ApiError } from "@/lib/api";

import { isOpen, SANDBOX_GATEWAY_PATH, sumAmounts } from "../payment-flow";
import type {
  BillLine,
  CreatePaymentInput,
  Demand,
  DemandItem,
  DemandStatus,
  FilingBill,
  Payment,
  PaymentProviders,
  ProviderAction,
  SandboxPaymentOutcome,
} from "../types";
import type { PaymentsRepository } from "./repository";

const DB_NAME = "dristi-payments";
// Raise this when you add a store, and create stores only if they're missing, so a
// browser on an older version upgrades cleanly. A browser on a newer version (from
// another branch) is reset, below.
const DB_VERSION = 1;

/** Which demand is a case's filing bill. */
type StoredBill = { caseId: string; demandId: string };
type StoredPayment = Omit<Payment, "action"> & {
  clientRequestId: string;
  demandItemIds: string[];
  createdAt: string;
};

interface PaymentsDB extends DBSchema {
  bills: { key: string; value: StoredBill };
  demands: { key: string; value: Demand };
  payments: { key: string; value: StoredPayment; indexes: { byDemand: string } };
}

let dbPromise: Promise<IDBPDatabase<PaymentsDB>> | null = null;

function openDatabase(): Promise<IDBPDatabase<PaymentsDB>> {
  return openDB<PaymentsDB>(DB_NAME, DB_VERSION, {
    upgrade(database) {
      if (!database.objectStoreNames.contains("bills")) {
        database.createObjectStore("bills", { keyPath: "caseId" });
      }
      if (!database.objectStoreNames.contains("demands")) {
        database.createObjectStore("demands", { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains("payments")) {
        const payments = database.createObjectStore("payments", { keyPath: "id" });
        payments.createIndex("byDemand", "demandId");
      }
    },
    blocking() {
      // Another tab is opening a newer version: let go, so it isn't left waiting.
      void dbPromise?.then((database) => database.close());
      dbPromise = null;
    },
  });
}

async function openOrReset(): Promise<IDBPDatabase<PaymentsDB>> {
  try {
    return await openDatabase();
  } catch (error) {
    // This browser has a newer version, left by another branch. It holds only demo
    // data, so start it over instead of failing every call.
    if (!(error instanceof DOMException && error.name === "VersionError")) throw error;
    await deleteDB(DB_NAME);
    return openDatabase();
  }
}

function db(): Promise<IDBPDatabase<PaymentsDB>> {
  dbPromise ??= openOrReset().catch((error: unknown) => {
    dbPromise = null; // let the next call try again
    throw error;
  });
  return dbPromise;
}

function refused(status: number, message: string, code: string, field?: string): ApiError {
  return new ApiError({
    kind: "http",
    status,
    message,
    code,
    fieldErrors: field ? { [field]: [message] } : undefined,
    fieldCodes: field ? { [field]: [code] } : undefined,
  });
}

/** The demo bill: Kerala's heads for one complainant with one advocate, one accused. */
const DEMO_LINES: BillLine[] = [
  line("COURT_FEE", "Court Fee", 12.5),
  line("LEGAL_BENEFIT_FEE", "Legal Benefit Fee", 12.5),
  line("ADVOCATE_WELFARE_FUND", "Advocate Welfare Fund — Complainant #1", 100, { advocates: 1 }),
  line("STIPEND_STAMP", "Stipend Stamp — Complainant #1", 25, { advocates: 1 }),
  line("ADVOCATE_CLERK_WELFARE_FUND", "Advocate Clerk Welfare Fund", 20),
  line("COMPLAINT_FEE", "Complaint Fee — cheques totalling ₹50000", 250),
  line("PROCESS_COURT_FEE", "Summons — Accused #1", 2, { addresses: 1, rounds: 1 }),
  line("PROCESS_COURT_FEE", "Warrant — Accused #1", 2, { addresses: 1, rounds: 1 }),
];

function line(
  chargeType: string,
  description: string,
  unitAmount: number,
  quantityBreakdown: Record<string, number> = {},
): BillLine {
  const quantity = Object.values(quantityBreakdown).reduce((product, n) => product * n, 1);
  return {
    chargeType,
    description,
    quantity,
    unitAmount,
    amount: quantity * unitAmount,
    quantityBreakdown,
  };
}

/** What a payer may choose here: the bank list stands in for e-GRAS's aggregators. */
const SANDBOX_PROVIDERS: PaymentProviders = {
  defaultProvider: "sandbox",
  providers: [
    {
      name: "sandbox",
      label: "Pay online (sandbox)",
      confirmation: "PROVIDER",
      options: [
        { code: "0001509", label: "SBI Aggregator", group: "NET_BANKING" },
        { code: "0300103", label: "Canara Bank Aggregator", group: "NET_BANKING" },
        { code: "0001508", label: "Union Bank of India Aggregator", group: "NET_BANKING" },
      ],
    },
  ],
};

/** A demand's totals and status, from its items, as the backend derives them. */
function recompute(demand: Demand): Demand {
  const live = demand.items.filter((item) => item.status !== "CANCELLED");
  const paid = live.filter((item) => item.status === "PAID");
  const status: DemandStatus =
    live.length === 0
      ? "CANCELLED"
      : paid.length === live.length
        ? "PAID"
        : paid.length > 0
          ? "PARTIALLY_PAID"
          : "RAISED";
  const totalAmount = sumAmounts(live);
  const paidAmount = sumAmounts(paid);
  return {
    ...demand,
    status,
    totalAmount,
    paidAmount,
    dueAmount: Math.round((totalAmount - paidAmount) * 100) / 100,
  };
}

function demandNumber(): string {
  return `DMD-${new Date().getFullYear()}-${String(Date.now() % 1_000_000).padStart(6, "0")}`;
}

function paymentNumber(): string {
  return `PAY-${new Date().getFullYear()}-${String(Date.now() % 1_000_000).padStart(6, "0")}`;
}

/** A made-up GRN: e-GRAS's receipt numbers are integers. */
function grn(): string {
  return String(10_000_000 + Math.floor(Math.random() * 90_000_000));
}

function gatewayAction(paymentId: string): ProviderAction {
  return {
    kind: "REDIRECT_FORM",
    url: SANDBOX_GATEWAY_PATH,
    method: "GET",
    fields: { payment_id: paymentId },
  };
}

function publicView(stored: StoredPayment, action: ProviderAction | null = null): Payment {
  return {
    id: stored.id,
    paymentNumber: stored.paymentNumber,
    demandId: stored.demandId,
    demandNumber: stored.demandNumber,
    amount: stored.amount,
    status: stored.status,
    provider: stored.provider,
    providerReference: stored.providerReference,
    needsReconciliation: stored.needsReconciliation,
    completedAt: stored.completedAt,
    failureCode: stored.failureCode,
    failureMessage: stored.failureMessage,
    action,
  };
}

const NOT_FOUND = "E00105";

export class IndexedDbPaymentsRepository implements PaymentsRepository {
  async getFilingBill(caseId: string): Promise<FilingBill> {
    const database = await db();
    const bill = await database.get("bills", caseId);
    const demand = bill ? await database.get("demands", bill.demandId) : undefined;
    const open = demand && demand.status !== "CANCELLED" ? demand : undefined;
    const totalAmount = sumAmounts(DEMO_LINES);
    const alreadyPaid = open?.paidAmount ?? 0;
    return {
      caseId,
      caseStatus: open?.status === "PAID" ? "UNDER_SCRUTINY" : "PENDING_PAYMENT",
      currency: "INR",
      lines: DEMO_LINES.map((l) => ({ ...l, quantityBreakdown: { ...l.quantityBreakdown } })),
      totalAmount,
      alreadyPaid,
      amountDue: Math.round((totalAmount - alreadyPaid) * 100) / 100,
      problems: [],
      demand: open
        ? {
            demandId: open.id,
            demandNumber: open.demandNumber,
            status: open.status,
            totalAmount: open.totalAmount,
            paidAmount: open.paidAmount,
            dueAmount: open.dueAmount,
          }
        : null,
    };
  }

  async raiseFilingBill(caseId: string): Promise<void> {
    const database = await db();
    if (await database.get("bills", caseId)) return;
    const items: DemandItem[] = DEMO_LINES.map((l) => ({
      id: crypto.randomUUID(),
      chargeType: l.chargeType,
      description: l.description,
      quantity: l.quantity,
      unitAmount: l.unitAmount,
      amount: l.amount,
      dueAmount: l.amount,
      status: "UNPAID",
      quantityBreakdown: { ...l.quantityBreakdown },
    }));
    const demand = recompute({
      id: crypto.randomUUID(),
      demandNumber: demandNumber(),
      caseId,
      status: "RAISED",
      totalAmount: 0,
      paidAmount: 0,
      dueAmount: 0,
      items,
    });
    const tx = database.transaction(["bills", "demands"], "readwrite");
    await Promise.all([
      tx.objectStore("demands").put(demand),
      tx.objectStore("bills").put({ caseId, demandId: demand.id }),
      tx.done,
    ]);
  }

  async fileAfterPayment(caseId: string): Promise<void> {
    const bill = await this.getFilingBill(caseId);
    if (bill.demand?.status !== "PAID") {
      throw refused(409, "The filing fees are not paid yet.", "E07043");
    }
  }

  async getDemand(demandId: string): Promise<Demand> {
    const demand = await (await db()).get("demands", demandId);
    if (!demand) throw refused(404, "No demand with that id.", NOT_FOUND);
    return demand;
  }

  async listDemandPayments(demandId: string): Promise<Payment[]> {
    const rows = await (await db()).getAllFromIndex("payments", "byDemand", demandId);
    return rows
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((row) => publicView(row));
  }

  async listProviders(): Promise<PaymentProviders> {
    return {
      defaultProvider: SANDBOX_PROVIDERS.defaultProvider,
      providers: SANDBOX_PROVIDERS.providers.map((p) => ({
        ...p,
        options: p.options.map((o) => ({ ...o })),
      })),
    };
  }

  async createPayment(input: CreatePaymentInput): Promise<Payment> {
    const database = await db();
    const demand = await database.get("demands", input.demandId);
    if (!demand) throw refused(404, "No demand with that id.", NOT_FOUND);

    const earlier = await database.getAllFromIndex("payments", "byDemand", demand.id);
    const replay = earlier.find((p) => p.clientRequestId === input.clientRequestId);
    if (replay) {
      return publicView(replay, replay.status === "PENDING" ? gatewayAction(replay.id) : null);
    }

    if (demand.status === "PAID" || demand.status === "CANCELLED") {
      throw refused(409, "This demand is already paid or cancelled.", "E06001");
    }
    const ids = input.demandItemIds;
    if (ids.length === 0) throw refused(400, "Choose at least one item to pay.", "E00001");
    if (new Set(ids).size !== ids.length) {
      throw refused(400, "The same demand item is listed more than once.", "E06004");
    }
    const items: DemandItem[] = [];
    for (const [i, itemId] of ids.entries()) {
      const item = demand.items.find((it) => it.id === itemId);
      const field = `demand_item_ids[${i}]`;
      if (!item) {
        throw refused(400, "This demand item does not belong to the demand.", "E06003", field);
      }
      if (item.status !== "UNPAID") {
        throw refused(409, "This demand item is already paid or cancelled.", "E06002", field);
      }
      items.push(item);
    }
    const inFlight = earlier.some(
      (p) => isOpen(p.status) && p.demandItemIds.some((itemId) => ids.includes(itemId)),
    );
    if (inFlight) {
      throw refused(409, "A payment for these items is already in progress.", "E06005");
    }

    const provider = SANDBOX_PROVIDERS.providers.find(
      (p) => p.name === (input.provider || SANDBOX_PROVIDERS.defaultProvider),
    );
    if (!provider) {
      throw refused(400, "This payment provider is not available.", "E06023", "provider");
    }
    // No bank sent: the backend uses its default (`EGRAS_DEFAULT_BANK`). One sent must be
    // one of the options offered.
    const bank = input.providerOptions?.bank;
    if (bank && !provider.options.some((o) => o.code === bank)) {
      throw refused(400, "This payment option is not valid.", "E06020", "provider_options.bank");
    }

    const stored: StoredPayment = {
      id: crypto.randomUUID(),
      paymentNumber: paymentNumber(),
      demandId: demand.id,
      demandNumber: demand.demandNumber,
      amount: sumAmounts(items),
      status: "PENDING",
      provider: provider.name,
      providerReference: null,
      needsReconciliation: false,
      completedAt: null,
      failureCode: null,
      failureMessage: null,
      clientRequestId: input.clientRequestId,
      demandItemIds: [...ids],
      createdAt: new Date().toISOString(),
    };
    await database.put("payments", stored);
    return publicView(stored, gatewayAction(stored.id));
  }

  async getPayment(paymentId: string): Promise<Payment> {
    const stored = await (await db()).get("payments", paymentId);
    if (!stored) throw refused(404, "No payment with that id.", NOT_FOUND);
    return publicView(stored);
  }

  /** The stand-in gateway settles the payment itself, so there is nothing to ask. */
  async confirmPayment(paymentId: string): Promise<Payment> {
    return this.getPayment(paymentId);
  }

  async getPaymentAction(paymentId: string): Promise<ProviderAction | null> {
    const stored = await (await db()).get("payments", paymentId);
    if (!stored) throw refused(404, "No payment with that id.", NOT_FOUND);
    if (stored.status !== "PENDING") {
      throw refused(409, "This payment is no longer waiting at the bank.", "E06025");
    }
    return gatewayAction(stored.id);
  }

  async settleSandboxPayment(paymentId: string, outcome: SandboxPaymentOutcome): Promise<void> {
    const database = await db();
    const stored = await database.get("payments", paymentId);
    if (!stored) throw refused(404, "No payment with that id.", NOT_FOUND);
    if (stored.status !== "PENDING") {
      throw refused(409, "This payment can no longer be completed.", "E06011");
    }
    // The bank has not answered yet: the payment stays open, as a slow bank leaves it.
    if (outcome === "pending") return;
    if (outcome === "failure") {
      await database.put("payments", {
        ...stored,
        status: "FAILED",
        failureCode: "SANDBOX_DECLINED",
        failureMessage: "The payment was declined on the sandbox gateway page.",
      });
      return;
    }
    const demand = await database.get("demands", stored.demandId);
    if (!demand) throw refused(404, "No demand with that id.", NOT_FOUND);
    const paid = recompute({
      ...demand,
      items: demand.items.map((item) =>
        stored.demandItemIds.includes(item.id) ? { ...item, status: "PAID", dueAmount: 0 } : item,
      ),
    });
    const tx = database.transaction(["payments", "demands"], "readwrite");
    await Promise.all([
      tx.objectStore("payments").put({
        ...stored,
        status: "SUCCESS",
        providerReference: grn(),
        completedAt: new Date().toISOString(),
      }),
      tx.objectStore("demands").put(paid),
      tx.done,
    ]);
  }

  async clear(): Promise<void> {
    const database = await db();
    const tx = database.transaction(["bills", "demands", "payments"], "readwrite");
    await Promise.all([
      tx.objectStore("bills").clear(),
      tx.objectStore("demands").clear(),
      tx.objectStore("payments").clear(),
      tx.done,
    ]);
  }
}
