"use client";

import * as React from "react";

import { useCaseReader } from "@/components/cases/case-reader";
import { useCourt } from "@/components/court/court-provider";
import { useCourtRole } from "@/components/employee/use-court-role";
import { useNumberingHolds } from "@/components/employee/use-order-numbering";
import { useOrderSigning } from "@/components/employee/use-order-signing";
import { usePendingOrders } from "@/components/employee/use-pending-orders";
import type { CaseRecord } from "@/lib/cases/types";
import type { NumberingHold } from "@/lib/employee/order-numbering";
import { pendingOrderHref, pendingOrderStage } from "@/lib/employee/pending-orders";
import { seatHolds } from "@/lib/employee/seat-roles";

/**
 * Whether the reader may mark evidence or a witness: a member of the court on its own case
 * page, whose seat drafts or signs orders (`EVM-26`), once the case is registered (`EVM-06`).
 */
export function useCanMarkEvidence(record: CaseRecord): boolean {
  const onCourtPage = useCaseReader() === "court";
  const seat = useCourtRole();
  const { court } = useCourt();
  return (
    onCourtPage &&
    record.stage !== "scrutiny" &&
    (seatHolds(seat, court, "order-drafter") || seatHolds(seat, court, "order-signer"))
  );
}

/** The page of the order that already has an item on this document or person, if any. */
function useHeldBy(subject: NumberingHold["subject"], caseId: string | undefined) {
  const holds = useNumberingHolds(caseId);
  const orders = usePendingOrders();
  const signing = useOrderSigning();
  return React.useCallback(
    (id: string): string | undefined => {
      const hold = holds.find((entry) => entry.subject === subject && entry.id === id);
      const order = hold && orders[hold.orderKey];
      if (!order) return undefined;
      return pendingOrderStage(order, signing) === "drafting"
        ? order.orderHref
        : pendingOrderHref(order.key);
    },
    [holds, orders, signing, subject],
  );
}

export function useHeldDocuments(caseId: string | undefined) {
  return useHeldBy("document", caseId);
}

export function useHeldParties(caseId: string | undefined) {
  return useHeldBy("party", caseId);
}
