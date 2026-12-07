import type { PaymentResult } from "@/lib/tasks/types";

/**
 * What a payment gateway can answer to one attempt. The task flows know the first three
 * (`PaymentResult`); a court-fee payment also tells apart the payer backing out on the
 * bank's page (`cancelled`) and the gateway never being reached (`unreachable`). Nothing
 * is taken in either.
 */
export type GatewayAnswer = PaymentResult | "cancelled" | "unreachable";

/** An answer that took no money and leaves the bill to pay again. */
export type UnpaidAnswer = Extract<GatewayAnswer, "failed" | "cancelled" | "unreachable">;

export const GATEWAY_ANSWERS: readonly GatewayAnswer[] = [
  "success",
  "pending",
  "failed",
  "cancelled",
  "unreachable",
];
