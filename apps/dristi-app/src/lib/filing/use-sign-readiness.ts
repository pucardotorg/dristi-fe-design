"use client";

import * as React from "react";

import { prepareCaseForSigning } from "./case-esign";
import { signReadiness, type SignReadiness } from "./sign-readiness";
import type { SigningPackageState } from "./use-signing-package";

/**
 * Whether Sign can offer signing yet (see `sign-readiness.ts`), and the way to prepare a
 * complete case that has no signing copy. Only this tab needs the answer.
 */
export function useSignReadiness({
  caseEsign,
  caseId,
  pkg,
  reloadPackage,
}: {
  caseEsign: boolean;
  caseId: string | undefined;
  pkg: SigningPackageState;
  /** Read the package again once it has been prepared, so the step opens on it. */
  reloadPackage: () => void;
}): {
  readiness: SignReadiness;
  /** Freeze the case and prepare the copy everyone signs; true when it was. */
  prepare: () => Promise<boolean>;
  preparing: boolean;
  /** Preparing failed; `null` otherwise. */
  prepareError: unknown;
} {
  const [preparing, setPreparing] = React.useState(false);
  const [prepareError, setPrepareError] = React.useState<unknown>(null);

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
    readiness: signReadiness(caseEsign, pkg),
    prepare,
    preparing,
    prepareError,
  };
}
