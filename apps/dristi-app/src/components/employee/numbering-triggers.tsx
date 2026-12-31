"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { useTriggerLock } from "@/components/employee/application-order-triggers";
import { useCourt } from "@/components/court/court-provider";
import { notify } from "@/components/feedback";
import { useOrderDrafts } from "@/components/employee/use-order-draft";
import { useOrderSigning } from "@/components/employee/use-order-signing";
import { usePendingOrders } from "@/components/employee/use-pending-orders";
import { useApplicationsReady, useLifecycleApplications } from "@/lib/applications/store";
import { giveNumbers } from "@/lib/cases/use-case-numbering";
import { isNotIntegratedError } from "@/lib/data/source";
import { numberingCaseOf } from "@/lib/employee/case-order";
import { editorDraftKey } from "@/lib/employee/order-drafts";
import { numberingSteps } from "@/lib/employee/order-numbering";
import { pendingOrderStage } from "@/lib/employee/pending-orders";

/**
 * Gives the exhibit and witness numbers a triggered order asks for (evidence-marking
 * `EVM-03`, `EVM-21`), wherever it was signed or completed: Pending orders, its own page,
 * or in bulk. Mounted once, by the court area; one tab acts, as for applications
 * (`application-order-triggers.tsx`). The repository counts an order once, so an order
 * seen again after a reload changes nothing. Renders nothing.
 */
export function NumberingTriggers() {
  const t = useTranslations();
  const { court } = useCourt();
  const orders = usePendingOrders();
  const signing = useOrderSigning();
  const drafts = useOrderDrafts();
  const ready = useApplicationsReady();
  const applications = useLifecycleApplications();
  const leader = useTriggerLock("dristi-numbering-triggers");
  const asked = React.useRef(new Set<string>());

  React.useEffect(() => {
    if (!leader || !ready) return;
    for (const order of Object.values(orders)) {
      if (pendingOrderStage(order, signing) !== "triggered") continue;
      const steps = numberingSteps(drafts[editorDraftKey(order.key)]?.blocks ?? []);
      const caseId = numberingCaseOf(order.key, order.caseNumber, applications);
      const id = `${court}:${order.key}`;
      if (steps.length === 0 || !caseId || asked.current.has(id)) continue;
      asked.current.add(id);
      giveNumbers(court, caseId, order.key, steps).catch((error: unknown) => {
        if (isNotIntegratedError(error)) console.warn(String(error));
        else notify.error(t("numberingTriggers_couldNotGiveNumbers", { heading: order.heading }));
      });
    }
    /* An order no longer triggered was reset with the sandbox: its key can be used again. */
    for (const id of asked.current) {
      const order = orders[id.slice(id.indexOf(":") + 1)];
      if (!order || pendingOrderStage(order, signing) !== "triggered") asked.current.delete(id);
    }
  }, [leader, ready, court, orders, signing, drafts, applications, t]);

  return null;
}
