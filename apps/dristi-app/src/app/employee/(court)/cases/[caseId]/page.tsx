import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CaseDetail } from "@/components/cases/case-detail";
import { ProfileProvider } from "@/components/shell/profile";
import { courtCaseRecord } from "@/lib/employee/case-order";
import { cognizanceCaseById } from "@/lib/employee/cognizance";
import { isoDay } from "@/lib/employee/hearings";

const DEMO_LISTING_ORDER_HREF = "/employee/hearings/h-241/order";

/** The case and the order screen Generate order opens for it. */
function courtCase(caseId: string) {
  const record = courtCaseRecord(caseId, isoDay(new Date()));
  /* Any case but a complaint at cognizance opens the order screen of the demo listing it
     stands in for — the cause list's View case opens this case for every listing (owner,
     2026-10-23). */
  return record
    ? {
        record,
        orderHref: cognizanceCaseById(caseId)
          ? `/employee/cognizance/${caseId}/order`
          : DEMO_LISTING_ORDER_HREF,
      }
    : undefined;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ caseId: string }>;
}): Promise<Metadata> {
  const { caseId } = await params;
  return { title: courtCase(caseId)?.record.caseNumber ?? "Case" };
}

/**
 * `/employee/cases/[caseId]` — the court's case view. It is the advocate's screen
 * (`components/cases/case-detail.tsx`) read as the court: no Share access, and Generate
 * order where Make filings stands (owner, 2026-10-13).
 *
 * `ProfileProvider` because the shared screen's bail and application panels read the
 * signed-in profile, and the court area does not mount the advocate's shell that holds it.
 *
 * Generate order opens the order screen: a cognizance act's for a complaint in that
 * queue, the demo listing's for any other case.
 */
export default async function CourtCasePage({
  params,
  searchParams,
}: {
  params: Promise<{ caseId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { caseId } = await params;
  const found = courtCase(caseId);
  if (!found) notFound();
  return (
    <ProfileProvider>
      <CaseDetail
        record={found.record}
        searchParams={await searchParams}
        reader="court"
        orderHref={found.orderHref}
      />
    </ProfileProvider>
  );
}
