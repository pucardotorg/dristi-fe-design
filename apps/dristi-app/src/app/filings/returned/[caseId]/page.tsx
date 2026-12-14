import type { Metadata } from "next";

import { BackendCorrectionScreen } from "@/components/scrutiny/backend-correction-screen";

export const metadata: Metadata = { title: "Returned from scrutiny" };

/**
 * One returned filing's correction screen, mounted against the backend case. The `caseId`
 * is the row id the "Returned from scrutiny" tab links by — the case id against the backend.
 */
export default async function ReturnedCorrectionPage({
  params,
}: {
  params: Promise<{ caseId: string }>;
}) {
  const { caseId } = await params;
  return <BackendCorrectionScreen caseId={decodeURIComponent(caseId)} />;
}
