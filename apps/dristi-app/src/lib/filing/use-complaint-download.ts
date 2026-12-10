"use client";

import * as React from "react";

import { IS_SANDBOX, isNotIntegratedError } from "@/lib/data/source";

import { getCaseFilingRepository } from "./data";
import type { FilingDraft } from "./types";

export type ComplaintDownloadState =
  | { status: "idle" }
  | { status: "preparing" }
  | { status: "done" }
  | { status: "not-connected" }
  | { status: "failed" };

/**
 * Download the complaint PDF the backend renders from the saved case, to print and sign
 * on paper. A locked case answers with the copy being signed. `download` is `null` for a
 * draft that never reached the backend: the host prints the page instead. In the sandbox
 * such a draft (the seeded samples) asks by its own id and gets the sample PDF, so the
 * demo behaves as a real filing does. Only this window needs the state; nothing is kept.
 */
export function useComplaintDownload(draft: Pick<FilingDraft, "id" | "caseId">): {
  state: ComplaintDownloadState;
  /** Answers where it ended, for a host that reports it its own way (a toast on a page). */
  download: (() => Promise<ComplaintDownloadState>) | null;
} {
  const [state, setState] = React.useState<ComplaintDownloadState>({ status: "idle" });
  const caseId = draft.caseId ?? (IS_SANDBOX ? draft.id : undefined);

  const download = React.useCallback(async (): Promise<ComplaintDownloadState> => {
    if (!caseId) return { status: "idle" };
    setState({ status: "preparing" });
    let next: ComplaintDownloadState;
    try {
      const pdf = await getCaseFilingRepository().getComplaintPdf(caseId);
      const url = URL.createObjectURL(pdf);
      const link = document.createElement("a");
      link.href = url;
      link.download = "complaint.pdf";
      link.click();
      // Revoked later, not at once: Safari still reads the URL after the click returns.
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      next = { status: "done" };
    } catch (error: unknown) {
      next = isNotIntegratedError(error) ? { status: "not-connected" } : { status: "failed" };
    }
    setState(next);
    return next;
  }, [caseId]);

  return { state, download: caseId ? download : null };
}
