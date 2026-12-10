/**
 * The payments repository against the DRISTI backend. Engineering owns this file.
 *
 * It implements the contract (`repository.ts`) one method at a time, as the backend's
 * endpoints arrive, calling them through `@/lib/api` and translating backend shapes
 * into the app's types (`../payments-api.ts`), so backend naming never reaches a screen.
 * Until a method exists, calling it rejects with `NotIntegratedError`.
 *
 *   getFilingBill      GET   /cases/{id}/fees                   → lines, totals, demand
 *   raiseFilingBill    POST  /cases/{id}/submit-for-payment
 *   fileAfterPayment   POST  /cases/{id}/submit-for-scrutiny
 *   getDemand          GET   /payments/demands/{id}             → items, statuses
 *   listDemandPayments GET   /payments/demands/{id}/payments    → page, newest first
 *   listProviders      GET   /payments/providers                → providers and options
 *   createPayment      POST  /payments/demands/{id}/payments    → payment, provider_action
 *   getPayment         GET   /payments/payments/{id}
 *   confirmPayment     POST  /payments/payments/{id}/confirm
 *   getPaymentAction   GET   /payments/payments/{id}/action     → provider_action, rebuilt
 *
 * The proxy adds the trailing slash to every path, as it does for every other endpoint.
 */

import { api, type ApiClient } from "@/lib/api";

import {
  toCreatePaymentBody,
  toDemand,
  toFilingBill,
  toPayment,
  toPayments,
  toProviders,
  toRebuiltAction,
} from "../payments-api";
import type {
  CreatePaymentInput,
  Demand,
  FilingBill,
  Payment,
  PaymentProviders,
  ProviderAction,
} from "../types";
import type { PaymentsRepository } from "./repository";

const id = encodeURIComponent;

export class HttpPaymentsRepository implements Partial<PaymentsRepository> {
  constructor(private readonly client: ApiClient = api) {}

  async getFilingBill(caseId: string, signal?: AbortSignal): Promise<FilingBill> {
    return toFilingBill(await this.client.get<unknown>(`cases/${id(caseId)}/fees`, { signal }));
  }

  async raiseFilingBill(caseId: string): Promise<void> {
    await this.client.post(`cases/${id(caseId)}/submit-for-payment`);
  }

  async fileAfterPayment(caseId: string): Promise<void> {
    await this.client.post(`cases/${id(caseId)}/submit-for-scrutiny`);
  }

  async getDemand(demandId: string, signal?: AbortSignal): Promise<Demand> {
    return toDemand(await this.client.get<unknown>(`payments/demands/${id(demandId)}`, { signal }));
  }

  async listDemandPayments(demandId: string, signal?: AbortSignal): Promise<Payment[]> {
    return toPayments(
      await this.client.get<unknown>(`payments/demands/${id(demandId)}/payments`, { signal }),
    );
  }

  async listProviders(signal?: AbortSignal): Promise<PaymentProviders> {
    return toProviders(await this.client.get<unknown>("payments/providers", { signal }));
  }

  async createPayment(input: CreatePaymentInput): Promise<Payment> {
    return toPayment(
      await this.client.post<unknown>(
        `payments/demands/${id(input.demandId)}/payments`,
        toCreatePaymentBody(input),
      ),
    );
  }

  async getPayment(paymentId: string, signal?: AbortSignal): Promise<Payment> {
    return toPayment(
      await this.client.get<unknown>(`payments/payments/${id(paymentId)}`, { signal }),
    );
  }

  async confirmPayment(paymentId: string): Promise<Payment> {
    return toPayment(await this.client.post<unknown>(`payments/payments/${id(paymentId)}/confirm`));
  }

  async getPaymentAction(paymentId: string): Promise<ProviderAction | null> {
    return toRebuiltAction(
      await this.client.get<unknown>(`payments/payments/${id(paymentId)}/action`),
    );
  }
}
