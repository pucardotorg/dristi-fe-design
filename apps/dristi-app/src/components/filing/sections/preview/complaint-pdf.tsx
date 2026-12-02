"use client";

/**
 * The Complaint PDF: the complaint exactly as the backend renders it from the saved case,
 * fetched fresh each time it opens (the backend renders it on every request, so it always
 * shows the latest saved details).
 *
 * Preview is never blocked, and neither is this: the PDF is fetched on an incomplete
 * filing too, and blanks print as they are (owner, 2026-12-03). Preview's own "What's
 * left" says what is missing. If the backend will not render this draft, that is said as
 * a refusal, with its reason, and no "Try again": asking again gets the same answer.
 *
 * Sign shows the same PDF: for a case locked for signing the backend answers with the copy
 * being signed, carrying every signature made so far.
 */

import * as React from "react";
import { useTranslations } from "next-intl";

import { isNotIntegratedError } from "@/lib/data/source";
import { complaintPdfRefused } from "@/lib/filing/complaint-pdf";
import { getCaseFilingRepository } from "@/lib/filing/data";
import { caseFilingErrorMessage } from "@/lib/filing/data/cases-api";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { StatusLine } from "@/components/ui/status-line";
import { PdfViewer } from "@/components/cases/pdf-viewer";

type LoadState =
  | { status: "loading" }
  | { status: "ready"; url: string }
  | { status: "refused"; reason: string }
  | { status: "not-connected" }
  | { status: "failed" };

export function ComplaintPdf({ caseId }: { caseId: string }) {
  const t = useTranslations();
  const [state, setState] = React.useState<LoadState>({ status: "loading" });
  // Bumped by "Try again" so the effect runs the load once more.
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    const controller = new AbortController();
    let url: string | null = null;
    getCaseFilingRepository()
      .getComplaintPdf(caseId, controller.signal)
      .then((pdf) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(pdf);
        setState({ status: "ready", url });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (isNotIntegratedError(error)) setState({ status: "not-connected" });
        else if (complaintPdfRefused(error)) {
          setState({ status: "refused", reason: caseFilingErrorMessage(error) });
        } else setState({ status: "failed" });
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [caseId, attempt]);

  const retry = () => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  };

  if (state.status === "loading") {
    return (
      <div className="flex items-center justify-center gap-3 py-16 text-body-compact text-muted-foreground">
        <Spinner className="size-5" />
        {t("complaintPdf_building")}
      </div>
    );
  }
  if (state.status === "refused") {
    return (
      <StatusLine tone="warning" title={t("complaintPdf_notMadeForThisDraft")}>
        {state.reason}
      </StatusLine>
    );
  }
  if (state.status === "not-connected") {
    return <StatusLine tone="neutral">{t("complaintPdf_notConnected")}</StatusLine>;
  }
  if (state.status === "failed") {
    return (
      <StatusLine
        tone="error"
        action={
          <Button variant="outline" onClick={retry}>
            {t("complaintPdf_tryAgain")}
          </Button>
        }
      >
        {t("complaintPdf_couldNotLoad")}
      </StatusLine>
    );
  }
  return (
    <PdfViewer
      src={state.url}
      title={t("complaintPdf_title")}
      className="h-[calc(100vh-18rem)] min-h-96"
    />
  );
}
