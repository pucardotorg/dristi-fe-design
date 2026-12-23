import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CaseOrderScreen } from "@/components/employee/case-order-screen";
import { courtCaseRecord } from "@/lib/employee/case-order";
import { isoDay } from "@/lib/employee/hearings";

export const metadata: Metadata = { title: "Order" };

/** An order on the case, outside a hearing (`case-order-screen.tsx`). */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ caseId: string }>;
  searchParams: Promise<{ round?: string | string[] }>;
}) {
  const { caseId } = await params;
  const { round } = await searchParams;
  const record = courtCaseRecord(decodeURIComponent(caseId), isoDay(new Date()));
  if (!record) notFound();
  const asked = Number(round);
  return (
    <CaseOrderScreen
      record={record}
      round={Number.isInteger(asked) && asked > 0 ? asked : undefined}
    />
  );
}
