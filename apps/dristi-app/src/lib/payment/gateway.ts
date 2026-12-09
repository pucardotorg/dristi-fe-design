import type { PaymentResult } from "@/lib/tasks/types";

/**
 * What a payment gateway can answer to one attempt. The task flows know the first three
 * (`PaymentResult`); a court-fee payment also tells apart the payer backing out on the
 * bank's page (`cancelled`) and the gateway never being reached (`unreachable`). Nothing
 * is taken in either. `paid-not-filed` is paid, but the backend could not file the case
 * yet (its scrutiny or court-routing rules refused it).
 */
export type GatewayAnswer = PaymentResult | "cancelled" | "unreachable" | "paid-not-filed";

/** An answer that took no money and leaves the bill to pay again. */
export type UnpaidAnswer = Extract<GatewayAnswer, "failed" | "cancelled" | "unreachable">;

export const GATEWAY_ANSWERS: readonly GatewayAnswer[] = [
  "success",
  "paid-not-filed",
  "pending",
  "failed",
  "cancelled",
  "unreachable",
];

/**
 * What the sandbox gateway says when it declines. The backend passes on the provider's
 * own words (`failure_message` on a payment), so this stays in English like theirs.
 */
export const SAMPLE_DECLINE_MESSAGE = "Declined by the issuing bank.";
