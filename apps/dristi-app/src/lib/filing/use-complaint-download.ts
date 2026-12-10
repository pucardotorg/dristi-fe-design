"use client";

import * as React from "react";

import { isNotIntegratedError } from "@/lib/data/source";

import { getCaseFilingRepository } from "./data";

export type ComplaintDownloadState =
  | { status: "idle" }
  | { status: "preparing" }
  | { status: "done" }
  | { status: "not-connected" }
  | { status: "failed" };

/**
 * Download the complaint PDF the backend renders from the saved case, to print and sign
 * on paper. A locked case answers with the copy being signed. `download` is `null` with
 * no case id (a draft that never reached the backend): the host prints the page instead.
 * Only this window needs the state; nothing is kept.
 */
export function useComplaintDownload(caseId: string | undefined): {
  state: ComplaintDownloadState;
  download: (() => Promise<void>) | null;
} {
  const [state, setState] = React.useState<ComplaintDownloadState>({ status: "idle" });

  const download = React.useCallback(async () => {
    if (!caseId) return;
    setState({ status: "preparing" });
    try {
      const pdf = await getCaseFilingRepository().getComplaintPdf(caseId);
      const url = URL.createObjectURL(pdf);
      const link = document.createElement("a");
      link.href = url;
      link.download = "complaint.pdf";
      link.click();
      // Revoked later, not at once: Safari still reads the URL after the click returns.
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setState({ status: "done" });
    } catch (error: unknown) {
      setState(isNotIntegratedError(error) ? { status: "not-connected" } : { status: "failed" });
    }
  }, [caseId]);

  return { state, download: caseId ? download : null };
}
