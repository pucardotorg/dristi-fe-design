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
 * The CSS variable the header publishes its height on, read by whatever has to
 * stick under it (the Case File viewer). On the page column, so it never leaks
 * past this one case.
 */
export const CASE_HEADER_HEIGHT_VAR = "--case-header-h";

/**
 * The case header's shell: stays under the top bar while the page scrolls,
 * once the header holds only the name, the number and the actions (owner and
 * lead designer, Nov 30).
 *
 * Desk layout only, the same `md` with a mouse or tablet on its side that lays
 * the header out in one row. Held upright or on a phone the header stacks to
 * three rows, and pinning that would take a third of the screen from the case.
 *
 * The negative margins put the page's own ground behind the header as far as
 * the column's padding, so content scrolling under it is cut off cleanly
 * rather than showing at its sides, and they cancel out at rest, where the
 * header sits exactly where it always did.
 */
export function StickyCaseHeader({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const node = ref.current;
    const column = node?.parentElement;
    if (!node || !column) return;
    const publish = () =>
      column.style.setProperty(CASE_HEADER_HEIGHT_VAR, `${node.getBoundingClientRect().height}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(node);
    return () => {
      observer.disconnect();
      column.style.removeProperty(CASE_HEADER_HEIGHT_VAR);
    };
  }, []);

  return (
    <header
      ref={ref}
      className="flex flex-col gap-4 bg-muted dark:bg-background md:pointer-fine:sticky md:landscape:sticky md:pointer-fine:top-14 md:landscape:top-14 md:pointer-fine:z-20 md:landscape:z-20 md:pointer-fine:-mx-8 md:landscape:-mx-8 md:pointer-fine:-my-4 md:landscape:-my-4 md:pointer-fine:px-8 md:landscape:px-8 md:pointer-fine:py-4 md:landscape:py-4"
    >
      {children}
    </header>
  );
}
