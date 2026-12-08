import type { Metadata } from "next";

import { ResumeDraft } from "@/components/filing/resume-draft";

export const metadata: Metadata = { title: "Opening your draft" };

/** A draft opened without a step goes on to the one the filer was last on. */
export default function Page() {
  return <ResumeDraft />;
}
