"use client";

import * as React from "react";

import { downloadComplaintPdf } from "./complaint-pdf-download";

/**
 * Download the case's complaint PDF (`downloadComplaintPdf`). `download` is `undefined`
 * without a case id: a draft that never reached the backend has no PDF file, so the
 * screen shows no download. A second press while one is running is ignored. A failure is
 * handed to `onError`, for the screen to say.
 */
export function useComplaintPdfDownload(
  caseId: string | undefined,
  onError: (error: unknown) => void,
): { download: (() => void) | undefined; downloading: boolean } {
  const [downloading, setDownloading] = React.useState(false);
  const running = React.useRef(false);
  const reportError = React.useRef(onError);
  React.useEffect(() => {
    reportError.current = onError;
  }, [onError]);

  const download = React.useCallback(() => {
    if (!caseId || running.current) return;
    running.current = true;
    setDownloading(true);
    downloadComplaintPdf(caseId)
      .catch((error: unknown) => reportError.current(error))
      .finally(() => {
        running.current = false;
        setDownloading(false);
      });
  }, [caseId]);

  return { download: caseId ? download : undefined, downloading };
}
