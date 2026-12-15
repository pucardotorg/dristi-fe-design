"use client";

/**
 * Whether a backend draft may be signed, asked of the backend when Sign opens. "Continue to
 * sign" on Preview and Sign in the steps rail ask before they open the step, but the step
 * is also reached without them: a draft resumes on the step this browser last showed, and a
 * link opens it straight. Asking here as well means nobody chooses how to sign a filing the
 * court would refuse at `submit-for-signing`.
 *
 * Nothing is locked or created: it is the same read `readyForSigning` makes. Pass no case
 * (a draft not on the backend, or one already locked for signing) and nothing is asked.
 */

import * as React from "react";

import { isNotIntegratedError } from "@/lib/data/source";

import { readyForSigning, type SigningCases } from "./case-esign";
import type { ValidationError } from "./validation";

export type SigningReadinessState =
  /** No case to ask about: signing goes on as before. */
  | { status: "idle" }
  | { status: "checking" }
  | { status: "ready" }
  | { status: "incomplete"; problems: ValidationError[] }
  /** The check isn't connected to the backend: signing goes on, as it did before the check. */
  | { status: "not-connected" }
  | { status: "failed" };

/** Whether signing may be offered: only once the backend has not found anything missing. */
export function signingAllowed(state: SigningReadinessState): boolean {
  return state.status === "idle" || state.status === "ready" || state.status === "not-connected";
}

/** The answer of one check, as the hook keeps it. Exported for its test. */
export async function checkSigningReadiness(
  caseId: string,
  cases?: SigningCases,
): Promise<Exclude<SigningReadinessState, { status: "idle" | "checking" }>> {
  try {
    const ready = await readyForSigning(caseId, cases ? { cases } : undefined);
    return ready.kind === "ready"
      ? { status: "ready" }
      : { status: "incomplete", problems: ready.problems };
  } catch (error) {
    if (isNotIntegratedError(error)) {
      console.warn(String(error));
      return { status: "not-connected" };
    }
    console.warn("[filing] couldn't check the filing before signing", error);
    return { status: "failed" };
  }
}

export function useSigningReadiness(caseId: string | undefined): {
  state: SigningReadinessState;
  retry: () => void;
} {
  const [tick, setTick] = React.useState(0);
  const key = caseId ? `${caseId}#${tick}` : "";
  const [answer, setAnswer] = React.useState<{ key: string; value: SigningReadinessState }>({
    key: "",
    value: { status: "idle" },
  });

  React.useEffect(() => {
    if (!caseId) return;
    let live = true;
    void checkSigningReadiness(caseId).then((value) => {
      if (live) setAnswer({ key, value });
    });
    return () => {
      live = false;
    };
  }, [caseId, key]);

  const retry = React.useCallback(() => setTick((t) => t + 1), []);
  const state: SigningReadinessState = !caseId
    ? { status: "idle" }
    : answer.key === key
      ? answer.value
      : { status: "checking" };
  return { state, retry };
}
