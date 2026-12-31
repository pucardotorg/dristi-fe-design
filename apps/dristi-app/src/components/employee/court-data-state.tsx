"use client";

import { PlugZapIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";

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
import type { CourtDataStatus } from "@/lib/employee/use-court-data";

type CourtDataStateProps = {
  status: Exclude<CourtDataStatus, "ready">;
  onRetry: () => void;
};

/**
 * Court data that is not on the screen yet: loading, failed (with Try again), or not
 * connected to the backend, which is a known state and offers no retry. The same states
 * Register cases shows, for the lists and pages read through `use-court-data.ts`.
 */
export function CourtDataState({ status, onRetry }: CourtDataStateProps) {
  const t = useTranslations();
  if (status === "loading") {
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-3 py-12 text-body text-muted-foreground"
      >
        <Spinner aria-hidden />
        {t("courtDataState_loading")}
      </div>
    );
  }
  const failed = status === "error";
  return (
    <Empty className="border-0 p-0" role={failed ? "alert" : "status"}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          {failed ? <TriangleAlertIcon aria-hidden /> : <PlugZapIcon aria-hidden />}
        </EmptyMedia>
        <EmptyTitle className="text-title-s font-semibold">
          {failed ? t("courtDataState_didntLoad") : t("courtDataState_notConnectedYet")}
        </EmptyTitle>
        <EmptyDescription className="text-body">
          {failed ? t("courtDataState_somethingWentWrong") : t("courtDataState_notConnectedDetail")}
        </EmptyDescription>
      </EmptyHeader>
      {failed ? (
        <EmptyContent>
          <Button variant="outline" onClick={onRetry}>
            {t("courtDataState_tryAgain")}
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  );
}
