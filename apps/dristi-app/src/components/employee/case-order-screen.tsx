"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { useCourt, useCourtText } from "@/components/court/court-provider";
import { OrderDoorScreen, type OrderDoor } from "@/components/employee/order-door-screen";
import { useCourtToday } from "@/components/employee/use-court-today";
import { useOrderSigning } from "@/components/employee/use-order-signing";
import { usePendingOrders } from "@/components/employee/use-pending-orders";
import { Button } from "@/components/ui/button";
import { partiesLabel, type CaseRecord } from "@/lib/cases/types";
import { localizeDeep } from "@/lib/court/localize";
import { applicationOrderContext } from "@/lib/employee/application-order-draft";
import { readOrderSigning } from "@/lib/employee/order-signing";
import { readPendingOrders } from "@/lib/employee/pending-orders";
import {
  CASE_ORDER_ORIGIN,
  caseOrderHref,
  caseOrderKey,
  openCaseOrderRound,
} from "@/lib/employee/case-order";
import { CURRENT_STAFF } from "@/lib/employee/content";
import { formatOrderDate } from "@/lib/employee/hearings";
import { EMPTY_ORDER_DRAFT } from "@/lib/employee/order-draft";

/**
 * An order on a case, outside a hearing (`ORD-06`): where Mark as evidence and Mark
 * witness lead, with their item already in the order (`lib/employee/case-order.ts`).
 */
export function CaseOrderScreen({ record, round }: { record: CaseRecord; round?: number }) {
  const orders = usePendingOrders();
  const signing = useOrderSigning();
  const router = useRouter();
  const current = openCaseOrderRound(record.id, orders, signing);
  /* A link without a round is fixed to the one being drafted when it opened: sending that
     order must not turn the page into the next, empty one. */
  React.useEffect(() => {
    if (round === undefined) {
      router.replace(
        caseOrderHref(
          record.id,
          openCaseOrderRound(record.id, readPendingOrders(), readOrderSigning()),
        ),
      );
    }
  }, [round, record.id, router]);
  return <CaseOrder key={round ?? current} record={record} round={round ?? current} />;
}

function CaseOrder({ record, round }: { record: CaseRecord; round: number }) {
  return <OrderDoorScreen door={useCaseOrderDoor(record, round)} />;
}

export function useCaseOrderDoor(record: CaseRecord, round: number): OrderDoor {
  const t = useTranslations();
  const { court } = useCourt();
  const courtText = useCourtText();
  const today = useCourtToday();
  const shown = React.useMemo(() => localizeDeep(record, court), [record, court]);
  const matter = partiesLabel(shown);
  const context = React.useMemo(
    () => applicationOrderContext(shown, shown.nextHearing?.on),
    [shown],
  );
  return {
    draftKey: caseOrderKey(record.id, round),
    origin: CASE_ORDER_ORIGIN,
    initial: EMPTY_ORDER_DRAFT,
    fixedIds: [],
    heading: matter,
    facts: [{ label: t("applicationOrderScreen_case"), value: shown.caseNumber, identifier: true }],
    courtLine: courtText(
      t("applicationOrderScreen_beforeTheCourt", { court: CURRENT_STAFF.court }),
    ),
    subLine: `${shown.caseNumber} · ${matter} · ${formatOrderDate(today)}`,
    navAction: (
      <Button asChild variant="outline" className="w-full shrink-0 sm:w-fit">
        <Link href={`/employee/cases/${encodeURIComponent(record.id)}`}>
          {t("caseOrderScreen_backToTheCase")}
        </Link>
      </Button>
    ),
    context,
    today,
    document: { caseNumber: shown.caseNumber, matter },
    caseRecord: record,
    startOnData: true,
  };
}
