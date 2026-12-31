"use client";

/**
 * The filing bill for the pay dialog, loaded from the backend (`loadCaseBill`) when the
 * window mounts, so a payment made in another tab or settled by the bank since is seen.
 * Nothing is shared between tabs: the bill is read fresh, never kept.
 */

import * as React from "react";

import { isNotIntegratedError } from "@/lib/data/source";

import { loadCaseBill, type CaseBill } from "./case-payment";

export type CaseBillState =
  | { status: "loading" }
  | { status: "ready"; bill: CaseBill }
  /** `notConnected`: the backend has no payments yet, which is not a failure to retry. */
  | { status: "error"; notConnected: boolean };

export function useCaseBill(caseId: string): { state: CaseBillState; reload: () => void } {
  const [state, setState] = React.useState<CaseBillState>({ status: "loading" });
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    const controller = new AbortController();
    loadCaseBill(caseId, controller.signal).then(
      (bill) => {
        if (!controller.signal.aborted) setState({ status: "ready", bill });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setState({ status: "error", notConnected: isNotIntegratedError(error) });
      },
    );
    return () => controller.abort();
  }, [caseId, attempt]);

  const reload = React.useCallback(() => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);
  return { state, reload };
}
