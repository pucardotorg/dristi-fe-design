import type { Metadata } from "next";

import { InstrumentStep } from "@/components/filing/sections/instrument-step";

export const metadata: Metadata = { title: "Cheque & return memo" };

export default function Page() {
  return <InstrumentStep />;
}
