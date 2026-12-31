"use client";

/**
 * What the numbering order items are filled against, read from where each part lives: the
 * case's documents and numbers (the cases repository), its people, and the orders still
 * under way on it, which hold whatever they already ask for (`order-numbering.ts`).
 */

import * as React from "react";
import { useTranslations } from "next-intl";

import { useCourt } from "@/components/court/court-provider";
import type { OrderDoor } from "@/components/employee/order-door-screen";
import { useOrderDrafts } from "@/components/employee/use-order-draft";
import { usePendingOrders } from "@/components/employee/use-pending-orders";
import { useLifecycleApplications } from "@/lib/applications/store";
import { isMarkableCaseFileDoc } from "@/lib/cases/case-file-format";
import { participantsFile } from "@/lib/cases/parties";
import type { CaseFileDocument, CaseRecord } from "@/lib/cases/types";
import { useCaseFile } from "@/lib/cases/use-case-file";
import { useCaseNumbering } from "@/lib/cases/use-case-numbering";
import { numberingCaseOf } from "@/lib/employee/case-order";
import type { ComposerBlock, ComposerContext } from "@/lib/employee/order-composer";
import type { OrderDraft } from "@/lib/employee/order-draft";
import { editorDraftKey } from "@/lib/employee/order-drafts";
import {
  numberingHolds,
  type NumberingContext,
  type NumberingHold,
  type NumberingParty,
} from "@/lib/employee/order-numbering";

const NO_DOCUMENTS: CaseFileDocument[] = [];

/** Everyone on a case who can be given a witness number (`EVM-17`), as its Parties tab lists them. */
export function useNumberingParties(record: CaseRecord | undefined): NumberingParty[] | undefined {
  const t = useTranslations();
  return React.useMemo(() => {
    if (!record) return undefined;
    try {
      const file = participantsFile(record);
      return [
        ...file.litigants.map((party) => ({
          id: party.id,
          name: party.name,
          role: t(
            party.side === "complainant" ? "orderNumbering_complainant" : "orderNumbering_accused",
          ),
        })),
        ...file.witnesses.map((witness) => ({
          id: witness.id,
          name: witness.name,
          role: t("orderNumbering_witness"),
        })),
      ];
    } catch {
      /* A case with no parties on file has nobody to number. */
      return [];
    }
  }, [record, t]);
}

/** What the case's orders not yet triggered ask for, so nothing is promised twice. */
export function useNumberingHolds(caseId: string | undefined): NumberingHold[] {
  const orders = usePendingOrders();
  const drafts = useOrderDrafts();
  const applications = useLifecycleApplications();
  const state = useCaseNumbering(caseId);
  const applied = state.status === "ready" ? state.numbering.orders : undefined;
  return React.useMemo(() => {
    if (!caseId) return [];
    return numberingHolds(
      Object.values(orders)
        .filter(
          (order) =>
            !applied?.[order.key] &&
            numberingCaseOf(order.key, order.caseNumber, applications) === caseId,
        )
        .map((order) => ({
          key: order.key,
          blocks: drafts[editorDraftKey(order.key)]?.blocks ?? [],
        })),
    );
  }, [caseId, orders, drafts, applications, applied]);
}

/**
 * One case's documents, people, numbers and holds. No `caseId` reads nothing: a reader who
 * cannot number anything asks for none of it.
 */
export function useNumberingContext({
  caseId,
  record,
  people,
  orderKey,
  ownBlocks,
}: {
  caseId: string | undefined;
  /** Absent for a hearing's listing, whose people come from `people`. */
  record?: CaseRecord;
  people?: readonly NumberingParty[];
  /** The order being written, for what it did once triggered. */
  orderKey?: string;
  /** Its items, while no list holds the order yet. */
  ownBlocks?: readonly ComposerBlock[];
}): NumberingContext {
  const t = useTranslations();
  const { court } = useCourt();
  const file = useCaseFile(caseId ?? "", Boolean(caseId));
  const state = useCaseNumbering(caseId);
  const holds = useNumberingHolds(caseId);
  const recordParties = useNumberingParties(record);

  return React.useMemo(() => {
    const all = file.status === "ready" ? file.documents : NO_DOCUMENTS;
    const numbering = state.status === "ready" ? state.numbering : undefined;
    const results = orderKey ? numbering?.orders[orderKey] : undefined;
    const own =
      orderKey && ownBlocks && !results
        ? numberingHolds([{ key: orderKey, blocks: ownBlocks }])
        : [];
    return {
      court,
      numbering: file.status === "ready" ? numbering : undefined,
      notConnected: state.status === "not-connected" || file.status === "not-connected",
      documents: all
        .filter((document) => isMarkableCaseFileDoc(all, document.id))
        .map(({ id, name, category }) => ({ id, name, category })),
      parties:
        recordParties ??
        (people ?? []).map(({ id, name, role }) => ({
          id,
          name,
          /* "PW-2" is the number itself; the list shows that on its own. */
          role: /^[PDC]W-\d+$/.test(role) ? t("orderNumbering_witness") : role,
        })),
      holds: [...holds, ...own],
      results,
    };
  }, [court, record, people, orderKey, ownBlocks, file, state, holds, recordParties, t]);
}

/** The door's context with the case's numbering in it. `draft` is the order as it stands. */
export function useOrderNumbering(door: OrderDoor, draft: OrderDraft): ComposerContext {
  const applications = useLifecycleApplications();
  const orders = usePendingOrders();
  const { context, draftKey, caseRecord } = door;
  const numbering = useNumberingContext({
    caseId: numberingCaseOf(draftKey, door.document.caseNumber, applications),
    record: caseRecord,
    people: context.people,
    orderKey: draftKey,
    ownBlocks: orders[draftKey] ? undefined : draft.blocks,
  });
  return React.useMemo(() => ({ ...context, numbering }), [context, numbering]);
}
