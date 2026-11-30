"use client";

import * as React from "react";

import { prepareCaseForSigning } from "./case-esign";
import { getCaseFilingRepository } from "./data";
import {
  needsEntryCheck,
  signReadiness,
  type EntryCheck,
  type SignReadiness,
} from "./sign-readiness";
import type { StepId } from "./steps";
import type { SigningPackageState } from "./use-signing-package";

/**
 * Sign's arrival check (see `sign-readiness.ts`): when the case has no signing copy, ask
 * the backend whether it is complete, and let the filer prepare it once it is. A draft
 * that never reached the backend is judged by its own sections instead. Only this
 * tab needs the answer; it is asked again on every visit.
 */
export function useSignReadiness({
  caseEsign,
  localDraft,
  incompleteSteps,
  caseId,
  pkg,
  reloadPackage,
}: {
  caseEsign: boolean;
  /** Not on the backend and nothing sent for signature yet: judged by its own sections. */
  localDraft: boolean;
  incompleteSteps: StepId[];
  caseId: string | undefined;
  pkg: SigningPackageState;
  /** Read the package again once it has been prepared, so the step opens on it. */
  reloadPackage: () => void;
}): {
  readiness: SignReadiness;
  /** Run the check again, after it could not run. */
  recheck: () => void;
  /** Freeze the case and prepare the copy everyone signs; true when it was. */
  prepare: () => Promise<boolean>;
  preparing: boolean;
  /** Preparing failed; `null` otherwise. */
  prepareError: unknown;
} {
  const [check, setCheck] = React.useState<EntryCheck>({ status: "idle" });
  const [attempt, setAttempt] = React.useState(0);
  const [preparing, setPreparing] = React.useState(false);
  const [prepareError, setPrepareError] = React.useState<unknown>(null);
  const needed = needsEntryCheck(caseEsign, pkg) && !!caseId;

  React.useEffect(() => {
    if (!needed || !caseId) return;
    const controller = new AbortController();
    getCaseFilingRepository()
      .validateCase(caseId, controller.signal)
      .then(
        ({ isValid, errors }) => {
          if (controller.signal.aborted) return;
          setCheck(isValid ? { status: "valid" } : { status: "invalid", problems: errors });
        },
        (error: unknown) => {
          if (!controller.signal.aborted) setCheck({ status: "failed", error });
        },
      );
    return () => controller.abort();
  }, [needed, caseId, attempt]);

  const recheck = React.useCallback(() => {
    setCheck({ status: "checking" });
    setAttempt((n) => n + 1);
  }, []);

  const prepare = React.useCallback(async () => {
    if (!caseId) return false;
    setPreparing(true);
    setPrepareError(null);
    try {
      await prepareCaseForSigning(caseId);
      reloadPackage();
      return true;
    } catch (error) {
      setPrepareError(error);
      return false;
    } finally {
      setPreparing(false);
    }
  }, [caseId, reloadPackage]);

  return {
    readiness: signReadiness({ caseEsign, localDraft, incompleteSteps, pkg, check }),
    recheck,
    prepare,
    preparing,
    prepareError,
  };
}
