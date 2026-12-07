"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

import { Identifier } from "@/components/chrome/identifier";
import type { PastCaseNumber } from "@/lib/cases/header";
import { PAGE_BACK_COLUMN, PageBackButton } from "@/components/shell/page-back-button";
import { cn } from "@/lib/utils";
import { useCaseReader } from "./case-reader";
import { CaseNumberHistory } from "./case-number-history";

import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useTranslations } from "next-intl";

/**
 * Back to the cases list: the product's one page-level back control.
 *
 * Not for the court. On the court side the top bar's trail is the way back and a page
 * carries no back control of its own (`lib/employee/navigation.ts`), and the court opens
 * a case in a tab of its own, where there is nothing to go back to.
 */
export function CaseBackButton() {
  const t = useTranslations();
  if (useCaseReader() === "court") return null;
  return (
    <div className={PAGE_BACK_COLUMN}>
      <PageBackButton href="/cases" label={t("caseHeaderParts_backToCases")} />
    </div>
  );
}

/**
 * The case number with its history icon riding right behind it.
 *
 * `Identifier` holds no room for its copy glyph at rest and opens to it on
 * hover, focus and "Copied", so the icon sits tight against the number and is
 * eased aside by the layout itself. The move lives in `Identifier`, once, for
 * every identifier in the product.
 */
export function CaseNumberLine({
  caseNumber,
  history,
  className,
}: {
  caseNumber: string;
  history: PastCaseNumber[];
  className?: string;
}) {
  const t = useTranslations();
  return (
    <span
      className={cn(
        "flex items-center gap-1 text-body-compact font-medium text-muted-foreground",
        className,
      )}
    >
      <Identifier value={caseNumber} label={t("caseHeaderParts_caseNumber")} />
      <span className="flex">
        <CaseNumberHistory history={history} />
      </span>
    </span>
  );
}

/**
 * The main stage and any secondary stages, each naming what it is on hover.
 * Secondary stages are not inside the main one: there is no hierarchy, and
 * several can be active at once (PM, Oct 8). So no pointer between them; the
 * main stage's fill against the secondary stages' outline is the only
 * difference, and the tooltip names it.
 */
export function CaseStageBadges({ stage, subStages }: { stage: ReactNode; subStages: string[] }) {
  const t = useTranslations();
  return (
    <TooltipProvider>
      <span className="flex flex-wrap items-center gap-1.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <span>{stage}</span>
          </TooltipTrigger>
          <TooltipContent side="bottom">{t("caseHeaderParts_caseStage")}</TooltipContent>
        </Tooltip>
        {subStages.map((label) => (
          <Tooltip key={label}>
            <TooltipTrigger asChild>
              <Badge variant="outline">{label}</Badge>
            </TooltipTrigger>
            <TooltipContent side="bottom">{t("caseHeaderParts_secondaryStage")}</TooltipContent>
          </Tooltip>
        ))}
      </span>
    </TooltipProvider>
  );
}

/**
 * The CSS variable the pinned section tab row publishes its height on, for
 * whatever sticks below it (the Case File viewer). Set on the page column
 * (`CASE_PAGE_ATTR`), so it never leaks past this one case.
 */
export const CASE_TABS_HEIGHT_VAR = "--case-tabs-h";
export const CASE_PAGE_ATTR = "data-case-page";

/** The desk layout's pinning: `md` with a mouse, or a tablet on its side. */
export const DESK_STICKY =
  "md:pointer-fine:sticky md:landscape:sticky md:pointer-fine:z-20 md:landscape:z-20";

/**
 * Publishes the element's height on its case page column, and keeps it current
 * as the element wraps or the window resizes. Removed again on unmount.
 */
export function usePublishedHeight<T extends HTMLElement>(variable: string) {
  const ref = useRef<T | null>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    const column = node?.closest<HTMLElement>(`[${CASE_PAGE_ATTR}]`);
    if (!node || !column) return;
    const publish = () =>
      column.style.setProperty(variable, `${node.getBoundingClientRect().height}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(node);
    return () => {
      observer.disconnect();
      column.style.removeProperty(variable);
    };
  }, [variable]);
  return ref;
}
