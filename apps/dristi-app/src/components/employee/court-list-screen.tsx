"use client";

import { notFound } from "next/navigation";

import { DocketCaseList, useCourtDocket } from "@/components/employee/docket-table";
import { PANEL } from "@/components/employee/for-you-lists";
import { courtList } from "@/lib/employee/court-lists";

/**
 * One of the court tab's case lists as a page of its own, laid out as a For you list page
 * is: the title, the count under it, then the list in one lifted panel.
 */
export function CourtListScreen({ slug }: { slug: string }) {
  const docket = useCourtDocket();
  const list = courtList(docket, slug);
  if (!list) notFound();
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-8 p-6 md:p-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-title font-semibold text-balance">{list.title}</h1>
        <p className="text-body text-muted-foreground tabular-nums">{list.summary}</p>
      </header>
      <section aria-label={list.title} className={PANEL}>
        <DocketCaseList id={`court-list-${list.slug}`} caption={list.title} rows={list.rows} daysHeader={list.daysHeader} />
      </section>
    </div>
  );
}
