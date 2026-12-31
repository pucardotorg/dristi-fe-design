"use client";

/**
 * Saves the case's sworn affidavit to the backend when the filer clicks Continue.
 *
 * The affidavit has its own endpoint (`PUT /cases/{id}/affidavit`, spec 0021 §5.4), not a
 * details section. Whatever the editor holds is sent as-is — including an affidavit the
 * filer has cleared: the backend is the one gate on emptiness (it refuses text that renders
 * as nothing), and its error is surfaced to the filer rather than the save being skipped
 * here. The draft reads the case's affidavit back as it opens (`useCaseCatchUp`).
 *
 * A draft without a `caseId` (sample and batch drafts, older drafts) is never sent anywhere.
 */

import * as React from "react";

import { getCaseFilingRepository } from "./data";
import { caseFilingErrorMessage } from "./data/cases-api";
import { useFiling } from "./store";

export type SaveResult = { ok: boolean; error?: string };

export function useAffidavit() {
  const { draft } = useFiling();
  const [error, setError] = React.useState<string | null>(null);

  /** PUT the affidavit text. `ok` is false on a failure. */
  const save = React.useCallback(
    async (affidavit: string): Promise<SaveResult> => {
      const caseId = draft.caseId;
      if (!caseId) return { ok: true };
      setError(null);
      try {
        await getCaseFilingRepository().saveAffidavit(caseId, affidavit);
        return { ok: true };
      } catch (err) {
        const message = caseFilingErrorMessage(err);
        setError(message);
        return { ok: false, error: message };
      }
    },
    [draft],
  );

  return { save, error, clearError: () => setError(null) };
}
