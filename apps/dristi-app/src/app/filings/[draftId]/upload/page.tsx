import { redirect } from "next/navigation";

import { stepHref } from "@/lib/filing/steps";

/**
 * The intake screen before the form is gone (owner, 2026-12-03). Its documents are on the
 * Documents step, so an old link or bookmark lands there.
 */
export default async function Page({ params }: { params: Promise<{ draftId: string }> }) {
  const { draftId } = await params;
  redirect(stepHref(decodeURIComponent(draftId), "documents"));
}
