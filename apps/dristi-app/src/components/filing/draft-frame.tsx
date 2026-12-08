"use client";

import Link from "next/link";
import { ArrowLeftIcon, FileQuestionIcon } from "lucide-react";

import { draftBreadcrumbLabel } from "@/lib/filing/selectors";
import { FILINGS_HOME } from "@/lib/filing/steps";
import { FilingProvider, useFiling } from "@/lib/filing/store";
import { CaseCatchUp } from "@/components/filing/case-catch-up";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { DraftBreadcrumbLabel } from "@/components/filing/chrome";
import { useTranslations } from "next-intl";

/** Names the loaded draft for the top bar's breadcrumb. */
function DraftTitle() {
  const { draft } = useFiling();
  return <DraftBreadcrumbLabel label={draftBreadcrumbLabel(draft)} caseType={draft.caseType} />;
}

/** "Opening your draft…", while the draft or its case is read. */
function Opening() {
  const t = useTranslations();
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-1 items-center justify-center py-16 text-body-compact text-muted-foreground"
    >
      <Spinner className="mr-2 size-4" />
      {t("draftFrame_openingYourDraft")}
    </div>
  );
}

/** Loads one draft into the store; shows the read state and the "no such draft" case. */
export function DraftFrame({ draftId, children }: { draftId: string; children: React.ReactNode }) {
  const t = useTranslations();
  return (
    <FilingProvider
      draftId={draftId}
      fallback={<Opening />}
      notFound={
        <div className="flex flex-1 items-center justify-center px-4 py-16">
          <Empty className="max-w-md">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FileQuestionIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle className="text-body font-semibold">
                {t("draftFrame_thisDraftIsntHereAnyMore")}
              </EmptyTitle>
              <EmptyDescription className="text-body">
                {t("draftFrame_itMayHaveBeenDiscardedOr")}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button asChild>
                <Link href={FILINGS_HOME}>
                  <ArrowLeftIcon data-icon="inline-start" aria-hidden />
                  {t("draftFrame_backToDashboard")}
                </Link>
              </Button>
            </EmptyContent>
          </Empty>
        </div>
      }
    >
      <DraftTitle />
      <CaseCatchUp fallback={<Opening />}>{children}</CaseCatchUp>
    </FilingProvider>
  );
}
