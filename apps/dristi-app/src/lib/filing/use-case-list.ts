"use client";

/**
 * The signed-in person's cases in some statuses, read from the backend case list
 * (`CaseFilingRepository.listCases`), never from this browser's drafts: the list is the
 * same on every device and shows nobody else's filings.
 *
 * Other tabs do not need to see a change at once: the list is read again whenever a screen
 * that shows it opens, and `reload` reads it on demand.
 */

import * as React from "react";

import { isNotIntegratedError } from "@/lib/data/source";

import { getCaseFilingRepository } from "./data";
import type { CaseStatus, CaseSummary } from "./types";

export type CaseListState =
  | { status: "loading" }
  | { status: "ready"; cases: CaseSummary[] }
  | { status: "not-connected" }
  | { status: "failed" };

/** The statuses a filing is still being drafted in, before it goes out for signature. */
export const DRAFTING: readonly CaseStatus[] = ["DRAFT_IN_PROGRESS"];

/** Cases the registry has not cleared — waiting for a scrutiny officer. */
export const SCRUTINY_STATUSES: readonly CaseStatus[] = ["UNDER_SCRUTINY"];

/** Cases the court has numbered and placed on its board. */
export const REGISTERED_STATUSES: readonly CaseStatus[] = ["REGISTERED"];

export function useCaseList(statuses: readonly CaseStatus[]): {
  state: CaseListState;
  reload: () => void;
} {
  // A stable key, so a caller passing a fresh array each render does not read again.
  const key = statuses.join(",");
  const [state, setState] = React.useState<{ key: string; tick: number; value: CaseListState }>({
    key,
    tick: 0,
    value: { status: "loading" },
  });
  const [tick, setTick] = React.useState(0);

  React.useEffect(() => {
    const controller = new AbortController();
    // Safe: `key` is only ever `statuses` joined, so each part is a `CaseStatus`.
    const wanted = key ? (key.split(",") as CaseStatus[]) : [];
    getCaseFilingRepository()
      .listCases(wanted, controller.signal)
      .then((cases) => setState({ key, tick, value: { status: "ready", cases } }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (isNotIntegratedError(error)) {
          // The missing method goes to the console for whoever connects it.
          console.warn(String(error));
          setState({ key, tick, value: { status: "not-connected" } });
          return;
        }
        console.warn("[filing] couldn't read the cases list", error);
        setState({ key, tick, value: { status: "failed" } });
      });
    return () => controller.abort();
  }, [key, tick]);

  const reload = React.useCallback(() => setTick((t) => t + 1), []);
  // A list for other statuses, or before a reload's answer, reads as loading.
  const current: CaseListState =
    state.key === key && state.tick === tick ? state.value : { status: "loading" };
  return { state: current, reload };
}
