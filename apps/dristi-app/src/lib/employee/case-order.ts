/**
 * An order on a case, passed outside a hearing (order-generation `ORD-06`): the one Mark
 * as evidence and Mark witness open with their item already in it (evidence-marking
 * `EVM-05`, `EVM-19`).
 *
 * It lives under `case:<id>`. A case takes more than one, so each after the first carries
 * its round, `case:<id>#2`, as an application's orders do. While one has not been sent for
 * signing, whatever is marked next joins it.
 */

import { findCaseRecord } from "@/lib/cases/party-cases";
import { partiesLabel, type CaseRecord } from "@/lib/cases/types";

import { cognizanceCaseById, cognizanceCaseRecord } from "./cognizance";
import { applicationIdOfOrderKey } from "./application-order-draft";
import { createItemBlock, type ComposerContext } from "./order-composer";
import { orderDraftKey, orderInitialDraft } from "./order-door";
import { EMPTY_ORDER_DRAFT } from "./order-draft";
import { readOrderDraft, writeOrderDraft } from "./order-drafts";
import { readOrderSigning, type OrderSigning } from "./order-signing";
import type { OrderTemplateId } from "./order-templates";
import { orderTitle } from "./order-title";
import {
  noteOrderDraft,
  noteOrderTextEdited,
  pendingOrderStage,
  readPendingOrders,
  type PendingOrders,
} from "./pending-orders";

const PREFIX = "case:";

/**
 * The case the court's case page shows. A complaint from the cognizance queue first, so
 * its View case opens that complaint and not a case on the advocate's list that happens to
 * share its id.
 */
export function courtCaseRecord(caseId: string, today: string): CaseRecord | undefined {
  const matter = cognizanceCaseById(caseId);
  return matter ? cognizanceCaseRecord(matter, today) : findCaseRecord(caseId);
}

export function caseOrderKey(caseId: string, round = 1): string {
  return round > 1 ? `${PREFIX}${caseId}#${round}` : `${PREFIX}${caseId}`;
}

/** The case and round a case order's key names, or null for any other order. */
export function caseOfOrderKey(key: string): { caseId: string; round: number } | null {
  const match = /^case:(.+?)(?:#(\d+))?$/.exec(key);
  return match ? { caseId: match[1], round: Number(match[2] ?? 1) } : null;
}

export function caseOrderHref(caseId: string, round: number): string {
  return `/employee/cases/${encodeURIComponent(caseId)}/order?round=${round}`;
}

/** The round still being drafted on this case, or the next one to start. */
export function openCaseOrderRound(
  caseId: string,
  orders: PendingOrders,
  signing: OrderSigning,
): number {
  let round = 1;
  for (;;) {
    const entry = orders[caseOrderKey(caseId, round)];
    if (!entry || pendingOrderStage(entry, signing) === "drafting") return round;
    round += 1;
  }
}

/**
 * The case an order's numbers are given on: a case record's id, or, for a hearing's
 * order, the case number its listing carries. Undefined where nothing names one.
 */
export function numberingCaseOf(
  orderKey: string,
  caseNumber: string | undefined,
  applications: readonly { id: string; caseId: string }[],
): string | undefined {
  const own = caseOfOrderKey(orderKey);
  if (own) return own.caseId;
  if (orderKey.startsWith("cognizance:")) return orderKey.split(":")[1];
  const applicationId = applicationIdOfOrderKey(orderKey);
  if (applicationId) return applications.find((entry) => entry.id === applicationId)?.caseId;
  return caseNumber;
}

/** Put an item in the case's order, starting the order if none is being drafted. */
export function addToCaseOrder(
  record: CaseRecord,
  type: OrderTemplateId,
  values: Record<string, string>,
  context: ComposerContext,
): string {
  const round = openCaseOrderRound(record.id, readPendingOrders(), readOrderSigning());
  const key = caseOrderKey(record.id, round);
  const href = caseOrderHref(record.id, round);
  const current = readOrderDraft(orderDraftKey(key), orderInitialDraft(EMPTY_ORDER_DRAFT));
  const draft = {
    ...current,
    blocks: [...current.blocks, createItemBlock(type, context, { values })],
  };
  writeOrderDraft(orderDraftKey(key), draft);
  /* Listed at once: the screens list an order from its first words, but this one already
     holds the documents or the party, and has to be findable to let them go. */
  noteOrderDraft({
    key,
    heading: partiesLabel(record),
    caseNumber: record.caseNumber,
    origin: CASE_ORDER_ORIGIN,
    title: orderTitle(draft),
    orderHref: href,
  });
  /* Order data already marked complete is looked at again now that it says more. */
  noteOrderTextEdited(key);
  return href;
}

/** Where a case order comes from, as Pending orders says it. */
export const CASE_ORDER_ORIGIN = "Case";
