import type { Metadata } from "next";

import { FilingShell } from "@/components/filing/filing-shell";
import { StartSection } from "@/components/filing/sections/start-section";

export const metadata: Metadata = { title: "Add the papers you have" };

/**
 * The one-time start screen. Outside the form sections' layout, so it shares the filing's
 * frame without the Sections rail: a setup step before the sections, not one of them.
 */
export default function Page() {
  return (
    <FilingShell steps={false}>
      <StartSection />
    </FilingShell>
  );
}
