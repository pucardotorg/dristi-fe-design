"use client";

import * as React from "react";

import { useHearingSession } from "@/components/employee/use-hearing-session";
import { useReaderPostsNextHearing } from "@/components/employee/use-next-hearing-entry";
import { useOrderDrafts } from "@/components/employee/use-order-draft";
import { useOrderSigning } from "@/components/employee/use-order-signing";
import { usePendingOrders } from "@/components/employee/use-pending-orders";
import { draftOrder, signOrder, type LifecycleApplication } from "@/lib/applications/lifecycle";
import {
  allotApplicationNumber,
  allotOrderId,
  applyStep,
  today,
  useApplicationsReady,
  useLifecycleApplications,
} from "@/lib/applications/store";
import {
  applicationOrderOutcomes,
  outcomeApplies,
  outcomeHearingDate,
  type ApplicationOrderKind,
} from "@/lib/employee/application-order-outcome";
import { hearingById } from "@/lib/employee/hearings";
import { applicationIdOfOrderKey } from "@/lib/employee/application-order-draft";
import { applicationWorkflow } from "@/lib/employee/application-outcome";
import { applyApplicationOutcome, orderApplied } from "@/lib/employee/application-outcome-steps";
import { orderTitle } from "@/lib/employee/order-title";
import { withCausePosting } from "@/lib/employee/order-draft";
import { editorDraftKey } from "@/lib/employee/order-drafts";
import { pendingOrderStage } from "@/lib/employee/pending-orders";
import { notify } from "@/components/feedback";
import { useTranslations } from "next-intl";

const SETTLED: Record<ApplicationOrderKind, string> = {
  accept: "accepted",
  reject: "rejected",
  dismiss: "dismissed",
};

/**
 * Orders whose signer has already been told what the order did — the workstation's quick
 * order says "Order signed. The application is accepted." itself — so the trigger applies
 * them without a second toast saying the same thing. Cleared once applied.
 */
const told = new Set<string>();

export function quietTrigger(orderKey: string): void {
  told.add(orderKey);
}

/**
 * Applies each triggered order's application items to the applications they decide
 * (`lib/employee/application-order-outcome.ts`). Mounted once, by the court area, so an
 * order triggers its applications wherever it was signed or completed — Pending orders,
 * its own page, or in bulk.
 *
 * The order is signed by the magistrate in Pending orders, so it is the magistrate's
 * signature the application records. Renders nothing.
 *
 * **One tab applies them.** Orders are kept in step across tabs (`browser-record.ts`), so
 * every open court tab sees an order become triggered; only the tab holding the
 * `dristi-order-triggers` lock acts on it, or two tabs would decide the same application
 * twice. Where the browser has no Web Locks, every tab acts, as before.
 */
export function ApplicationOrderTriggers() {
  const t = useTranslations();
  const ready = useApplicationsReady();
  const apps = useLifecycleApplications();
  const orders = usePendingOrders();
  const signing = useOrderSigning();
  const drafts = useOrderDrafts();
  const session = useHearingSession();
  const readerPosts = useReaderPostsNextHearing();
  /* An outcome that could not be applied is said once, not on every render after. */
  const reported = React.useRef(new Set<string>());
  const leader = useTriggerLock("dristi-order-triggers");

  React.useEffect(() => {
    if (!ready || !leader) return;
    const on = today();
    for (const order of Object.values(orders)) {
      if (pendingOrderStage(order, signing) !== "triggered") continue;
      const typed = drafts[editorDraftKey(order.key)];
      if (!typed) continue;
      /* A hearing's next date is the cause list's when the reader enters it (owner,
         2026-10-15). */
      const draft =
        readerPosts && hearingById(order.key)
          ? withCausePosting(typed, session.postings[order.key])
          : typed;

      /* An order on an application: its Application item moves the application —
         onboarding, listing and deciding it (owner, 2026-10-21). */
      const ownerId = applicationIdOfOrderKey(order.key);
      const owner = ownerId ? apps.find((app) => app.id === ownerId) : undefined;
      const outcome = draft.applicationOutcome;
      const workflowOf = (app: LifecycleApplication) => ({
        workflow: applicationWorkflow(app.type),
        hearingOn: draft.next === "list" && draft.nextDate ? draft.nextDate : undefined,
      });
      /* Tried first with nothing allotted: a number or order id is spent only on an
         order that moves the application. */
      const applies =
        owner &&
        outcome &&
        !orderApplied(owner, order.key) &&
        applyApplicationOutcome(
          owner,
          outcome,
          { key: order.key, id: "", title: "", text: "", signedOn: on },
          { allotNumber: () => "", ...workflowOf(owner) },
        ) !== null;
      if (owner && outcome && applies) {
        let summary = "";
        const result = applyStep(owner.id, (app: LifecycleApplication) => {
          const next = applyApplicationOutcome(
            app,
            outcome,
            {
              key: order.key,
              id: allotOrderId(),
              title: orderTitle(draft),
              text: draft.body?.text ?? "",
              signedOn: on,
            },
            { allotNumber: () => allotApplicationNumber(on), ...workflowOf(app) },
          );
          summary = next?.orders?.at(-1)?.summary ?? "";
          return next ?? app;
        });
        const id = `${order.key}:outcome`;
        if (result.ok && summary) {
          notify.success(
            t("applicationOrderTriggers_typeLabelApplicationSummary", {
              typeLabel: owner.typeLabel,
              summary,
            }),
          );
        } else if (!result.ok && !reported.current.has(id)) {
          reported.current.add(id);
          notify.error(
            t("applicationOrderTriggers_typeLabelApplicationCouldNotBe", {
              typeLabel: owner.typeLabel,
              error: result.error,
            }),
          );
        }
      }
      for (const outcome of applicationOrderOutcomes(draft.blocks)) {
        const application = apps.find((app) => app.id === outcome.applicationId);
        if (!application || !outcomeApplies(outcome, application)) continue;
        const result = applyStep(application.id, (app: LifecycleApplication) =>
          signOrder(
            draftOrder(
              app,
              "magistrate",
              {
                kind: outcome.kind,
                text: draft.body?.text ?? "",
                newHearingOn: outcomeHearingDate(outcome, app, draft),
              },
              on,
            ),
            "magistrate",
            allotOrderId(),
            on,
          ),
        );
        const label = `${application.typeLabel} application`;
        const id = `${order.key}:${application.id}`;
        if (result.ok) {
          if (!told.delete(order.key)) {
            notify.success(
              t("applicationOrderTriggers_labelSettledByTheSignedOrder", {
                label,
                SETTLED: SETTLED[outcome.kind],
              }),
            );
          }
        } else if (!reported.current.has(id)) {
          reported.current.add(id);
          notify.error(
            t("applicationOrderTriggers_labelCouldNotBeSettledError", {
              label,
              SETTLED: SETTLED[outcome.kind],
              error: result.error,
            }),
          );
        }
      }
    }
  }, [ready, leader, apps, orders, signing, drafts, session, readerPosts, t]);

  return null;
}

/**
 * Whether this tab holds the named lock that applies triggered orders. Held for as long as the
 * tab is open; when it closes, the next tab waiting takes it.
 */
export function useTriggerLock(name: string): boolean {
  /* Without Web Locks there is nothing to wait for: every tab acts. Nothing renders
     from this, so the server's `false` cannot disagree with anything on screen. */
  const [held, setHeld] = React.useState<boolean>(
    () => typeof navigator !== "undefined" && !navigator.locks,
  );
  React.useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.locks) return;
    const release = new AbortController();
    navigator.locks
      .request(name, { signal: release.signal }, () => {
        setHeld(true);
        return new Promise<void>((resolve) => {
          release.signal.addEventListener("abort", () => resolve());
        });
      })
      .catch(() => {
        /* Aborted while waiting — this tab is going away. */
      });
    return () => {
      release.abort();
      setHeld(false);
    };
  }, [name]);
  return held;
}
