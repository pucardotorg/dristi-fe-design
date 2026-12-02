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
 * The CSS variables the pinned parts of a case page publish their heights on:
 * the header, then the section tab row under it. Whatever sticks below them
 * (the tab row, the Case File viewer) reads these. Set on the page column
 * (`CASE_PAGE_ATTR`), so they never leak past this one case.
 */
export const CASE_HEADER_HEIGHT_VAR = "--case-header-h";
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

/**
 * The case header's shell: stays under the top bar while the page scrolls,
 * once the header holds only the name, the number and the actions (owner and
 * lead designer, Nov 30). The section tabs pin right under it
 * (`CaseSectionTabs`), so content scrolls away beneath the tabs' divider.
 *
 * Desk layout only. Held upright or on a phone the header stacks to three
 * rows, and pinning that would take a third of the screen from the case.
 *
 * The negative margins put the page's own ground behind the header as far as
 * the column's padding, so content scrolling under it is cut off cleanly
 * rather than showing at its sides, and they cancel out at rest, where the
 * header sits exactly where it always did. At the top it takes the column's
 * whole padding plus the top bar's 1px hairline (the bar is 3.5rem and its
 * border), and at the foot the column's whole gap to the tab row, so the
 * header and the tabs already rest where they pin: nothing creeps up before
 * it sticks.
 */
export function StickyCaseHeader({ children }: { children: ReactNode }) {
  const ref = usePublishedHeight<HTMLElement>(CASE_HEADER_HEIGHT_VAR);
  return (
    <header
      ref={ref}
      className={cn(
        DESK_STICKY,
        "flex flex-col gap-4 bg-muted dark:bg-background md:pointer-fine:top-14 md:landscape:top-14 md:pointer-fine:-mx-8 md:landscape:-mx-8 md:pointer-fine:-mt-[calc(theme(spacing.8)+1px)] md:landscape:-mt-[calc(theme(spacing.8)+1px)] md:pointer-fine:-mb-6 md:landscape:-mb-6 md:pointer-fine:px-8 md:landscape:px-8 md:pointer-fine:pt-[calc(theme(spacing.8)+1px)] md:landscape:pt-[calc(theme(spacing.8)+1px)] md:pointer-fine:pb-6 md:landscape:pb-6",
      )}
    >
      {children}
    </header>
  );
}
