import type { PaymentResult } from "@/lib/tasks/types";

/**
 * What a payment gateway can answer to one attempt. The task flows know the first three
 * (`PaymentResult`); a court-fee payment also tells apart the payer backing out on the
 * bank's page (`cancelled`, told the same as a decline), the app not reaching our server
 * (`offline`: the payer's connection), our server not reaching the gateway
 * (`unreachable`: the gateway is down, E06015) and the gateway refusing to start the
 * payment because of a setup problem on our side (`refused`, E06014). None of the last
 * three reaches the bank, so nothing is taken. Only `offline` is the payer's to fix;
 * trying again can work after `unreachable`, but `refused` fails the same way until the
 * backend is fixed. `paid-not-filed` is paid, but the backend could not file the case
 * yet (its scrutiny or court-routing rules refused it).
 */
export type GatewayAnswer =
  PaymentResult | "cancelled" | "offline" | "unreachable" | "refused" | "paid-not-filed";

/** An answer that did not pay the bill and leaves it to pay again. */
export type UnpaidAnswer = Extract<
  GatewayAnswer,
  "failed" | "cancelled" | "offline" | "unreachable" | "refused"
>;

export const GATEWAY_ANSWERS: readonly GatewayAnswer[] = [
  "success",
  "paid-not-filed",
  "pending",
  "failed",
  "cancelled",
  "offline",
  "unreachable",
  "refused",
];

/**
 * What the sandbox gateway says when it declines. The backend passes on the provider's
 * own words (`failure_message` on a payment), so this stays in English like theirs.
 */
export const SAMPLE_DECLINE_MESSAGE = "Declined by the issuing bank.";
