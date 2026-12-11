"use client";

import { RotateCwIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { useCaseCatchUp } from "@/lib/filing/use-case-catch-up";
import { affidavitHtml } from "@/components/filing/sections/preview/derive";
import { PageOutcome } from "@/components/feedback";
import { Button } from "@/components/ui/button";

type CaseCatchUpProps = {
  children: React.ReactNode;
  /** Shown while the draft's case is read. */
  fallback: React.ReactNode;
};

/**
 * Holds the filing screens back until the open draft has caught up with its backend case,
 * so every one of them starts from what the case holds. If the case can't be read, says so
 * with a way to try again, rather than opening on a copy that has none of its documents.
 * Goes inside `FilingProvider` and `ProfileProvider`.
 */
export function CaseCatchUp({ children, fallback }: CaseCatchUpProps) {
  const t = useTranslations();
  const { ready, failed, retry } = useCaseCatchUp(affidavitHtml);
  if (ready) return <>{children}</>;
  if (!failed) return <>{fallback}</>;
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-16">
      <PageOutcome
        tone="error"
        as="p"
        title={t("caseCatchUp_couldNotOpen")}
        body={t("caseCatchUp_checkYourConnection")}
        action={
          <Button type="button" variant="outline" onClick={retry}>
            <RotateCwIcon data-icon="inline-start" aria-hidden />
            {t("caseCatchUp_tryAgain")}
          </Button>
        }
      />
    </div>
  );
}
