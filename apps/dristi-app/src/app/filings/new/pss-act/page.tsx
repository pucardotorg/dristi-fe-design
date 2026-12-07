import type { Metadata } from "next";

import { NewFiling } from "@/components/filing/new-filing";
import { PSS_CASE_TYPE } from "@/lib/filing/options";

export const metadata: Metadata = { title: PSS_CASE_TYPE.title };

/** Creates a blank PSS Act draft and opens it at the documents step. */
export default function NewPssFilingPage() {
  return <NewFiling caseType={PSS_CASE_TYPE.code} />;
}
