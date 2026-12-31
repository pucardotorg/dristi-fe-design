"use client";

import * as React from "react";

import { isNotIntegratedError } from "@/lib/data/source";

import { getCaseFilingRepository } from "./data";
import type { ReturnedFiling } from "./data/repository";

export type ReturnedFilingsStatus = "loading" | "ready" | "error" | "not-connected";

export type ReturnedFilingsResult = {
  /** The filer's returned-from-scrutiny cases; empty until loaded, on failure, or when none. */
  returnedFilings: ReturnedFiling[];
  status: ReturnedFilingsStatus;
  /** Re-run the fetch. */
  reload: () => void;
};

/**
 * The signed-in filer's returned-from-scrutiny filings, from `getCaseFilingRepository()`.
 *
 * `not-connected` (`isNotIntegratedError`) is told apart from `error`, so the tab can show
 * each as itself. The data feeds the filing dashboard's "Returned from scrutiny" tab; the
 * sandbox serves the demo returns and the backend serves the real ones, the same screen.
 */
export function useReturnedFilings(): ReturnedFilingsResult {
  const [returnedFilings, setReturnedFilings] = React.useState<ReturnedFiling[]>([]);
  const [ready, setReady] = React.useState(false);
  const [failure, setFailure] = React.useState<"error" | "not-connected" | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await getCaseFilingRepository().listReturnedFilings();
        if (cancelled) return;
        setReturnedFilings(result);
        setFailure(null);
      } catch (error) {
        if (cancelled) return;
        setFailure(isNotIntegratedError(error) ? "not-connected" : "error");
      }
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  const reload = React.useCallback(() => {
    setReady(false);
    setReloadTick((tick) => tick + 1);
  }, []);

  const status: ReturnedFilingsStatus = !ready ? "loading" : (failure ?? "ready");
  return { returnedFilings, status, reload };
}
