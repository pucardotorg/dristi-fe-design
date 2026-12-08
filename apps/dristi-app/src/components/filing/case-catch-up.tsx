"use client";

import { useCaseCatchUp } from "@/lib/filing/use-case-catch-up";
import { affidavitHtml } from "@/components/filing/sections/preview/derive";

type CaseCatchUpProps = {
  children: React.ReactNode;
  /** Shown while the draft's case is read. */
  fallback: React.ReactNode;
};

/**
 * Holds the filing screens back until the open draft has caught up with its backend case,
 * so every one of them starts from what the case holds. Goes inside `FilingProvider` and
 * `ProfileProvider`.
 */
export function CaseCatchUp({ children, fallback }: CaseCatchUpProps) {
  const ready = useCaseCatchUp(affidavitHtml);
  return <>{ready ? children : fallback}</>;
}
