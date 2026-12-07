"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { CaseLink as Link } from "@/components/cases/case-reader";
import { useCaseRouter } from "@/components/cases/case-reader";
import { HourglassIcon } from "lucide-react";

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  CASE_TABS_HEIGHT_VAR,
  DESK_STICKY,
  usePublishedHeight,
} from "@/components/cases/case-header-parts";
import { OverflowTabsList } from "@/components/chrome/overflow-tabs";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import {
  CASE_NAV_SECTIONS,
  caseSectionHref,
  isCaseSection,
  isNavSection,
  type CaseSection,
} from "@/lib/cases/sections";
import { cn } from "@/lib/utils";
import { useStuck } from "@/hooks/use-stuck";
import { useTranslations } from "next-intl";

const STRIP_LABEL = "caseSectionTabs_caseFileSections";

/**
 * Pins the tab row under the top bar on the desk layout (owner, Dec 2; the
 * header above it scrolls away, lead designer, Dec 7): content scrolls away
 * beneath the row's divider, so the way to the other sections never leaves
 * the screen. The page ground behind it reaches the column's edges, so
 * content passing under it is cut off cleanly, and 16px above the row, so
 * the pinned row has headroom under the top bar (owner, Dec 7: 24px was a
 * little much). At rest that headroom is part of the column's 24px gap above
 * the tabs (`SECTION_FRAME` takes it back),
 * so nothing moves before it pins.
 *
 * Once the row has pinned, content is under it, so it takes the DS's resting
 * lift (`shadow-raised`) to show it passing beneath (owner, Dec 2). Until
 * then, while the header is still scrolling away, it lies flat. The lift sits on
 * the ruled row, not the page-wide ground behind it, and is clipped to fall
 * only below, so it spans exactly the divider's width.
 */
function PinnedStrip({ children }: { children: ReactNode }) {
  const ref = usePublishedHeight<HTMLDivElement>(CASE_TABS_HEIGHT_VAR);
  const stuck = useStuck(ref);
  return (
    <div
      ref={ref}
      className={cn(
        DESK_STICKY,
        "bg-muted dark:bg-background md:pointer-fine:top-14 md:landscape:top-14 md:pointer-fine:-mx-8 md:landscape:-mx-8 md:pointer-fine:px-8 md:landscape:px-8 md:pointer-fine:pt-4 md:landscape:pt-4",
      )}
    >
      <div
        className={cn(
          STRIP_ROW,
          "transition-shadow",
          stuck &&
            "md:pointer-fine:shadow-raised md:landscape:shadow-raised md:pointer-fine:[clip-path:inset(0_0_-0.5rem_0)] md:landscape:[clip-path:inset(0_0_-0.5rem_0)]",
        )}
      >
        {children}
      </div>
    </div>
  );
}

/** The scrolling gutter the row sits in, and the rule under it. Exported so
 *  a tab row inside a section (Notice/Process Status's people) is this row. */
export const STRIP_ROW = "overflow-x-auto border-b border-hairline";

/**
 * What this file sets on a destination, either side of the branch below: the
 * control height and no flex-grow, so labels keep their own widths. Type
 * stays the primitive's own compact size, as on every other tab strip.
 */
export const STRIP_ITEM = "h-10 flex-none px-3 text-body-compact";

/** The line `TabsList` and its triggers, as the strip sets them. */
export const STRIP_LIST = "h-10 w-full justify-start rounded-none";
export const STRIP_TRIGGER = STRIP_ITEM;

/**
 * `TabsTrigger`'s own resting appearance, for the branch that cannot use
 * `TabsTrigger`. Copied from the primitive rather than reinterpreted — focus
 * ring included — so a reader cannot tell which branch drew the row. Only the
 * selected-state classes are left out, because in that branch nothing is.
 */
const STRIP_LINK = cn(
  STRIP_ITEM,
  "relative inline-flex items-center justify-center gap-1.5 rounded-md border border-transparent py-0.5 font-medium whitespace-nowrap text-muted-foreground transition-all hover:text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring",
);

/**
 * In-file section nav. Line TabsList (underline), not the pill track —
 * case peek uses the same chrome; the cases list keeps default because
 * those are mutually exclusive populations. Height only on TabsList
 * (h-10). Nine destinations will not fit a phone width, so the row
 * scrolls rather than crushing labels (RESPONSIVE).
 *
 * The primitive hangs the mark at after:bottom-[-5px] for a padded
 * track. overflow-x-auto clips that hang (x-scroll forces y-clip), so
 * catching it with pb-1 leaves a gap above the divider. Sit the mark
 * at after:-bottom-px so it meets the divider.
 *
 * Two renderings, because a section can be routable without being in the
 * strip (`UNLISTED_SECTIONS` — Hearings today). Arriving at one of those, the
 * strip has no tab to mark, and a `Tabs` whose value matches no trigger is
 * not a cosmetic gap: no trigger carries `aria-selected="true"`, so the
 * widget tells a screen-reader user they are on none of nine tabs while the
 * page plainly shows them somewhere, and Radix still labels the visible panel
 * with an `aria-labelledby` pointing at a trigger id that was never rendered.
 * Both are WAI-ARIA 1.2 defects (ACCESSIBILITY 2, 3).
 *
 * So an unlisted section drops the tab widget and the row renders as what it
 * has been all along — links to the rest of the case file, none of them
 * current. Navigation with no current item is ordinary; a tablist with no
 * selected tab is not. It is also the way back: every other section is one
 * click away, in the same place and the same order as on every other screen,
 * and the section you are on names itself in its own heading below.
 *
 * The row is the same row either way — same gutter, same metrics, same
 * resting and focus treatment, off the constants above — so nothing shifts
 * when you cross the branch.
 */
/**
 * The tab row and its section, on the desk layout:
 * - `-mt-4` takes back the part of the column's gap above the tabs that the
 *   row's own headroom now fills (`PinnedStrip`).
 * - At least the window's height under the top bar, less the page's bottom
 *   padding, so every section is tall enough for the row to stay pinned.
 *   Without it a short section, or one still loading, shortened the page
 *   under a reader scrolled past the header, and the browser dropped them
 *   back to the top on every switch (owner, Dec 7).
 */
const SECTION_FRAME =
  "flex min-w-0 flex-col gap-4 md:pointer-fine:-mt-4 md:landscape:-mt-4 md:pointer-fine:min-h-[calc(100svh-theme(spacing.14)-theme(spacing.8))] md:landscape:min-h-[calc(100svh-theme(spacing.14)-theme(spacing.8))]";

/**
 * Switching sections with the tab row pinned keeps it pinned, and opens the
 * new section at its own top, right under the row (owner, Dec 7). Scrolled
 * less far than that, the page stays where it is. `frame` is the section's
 * frame (`SECTION_FRAME`): its top is where the row rests, so the row pins
 * when the frame's top reaches the row's sticky offset.
 */
function useKeepPinnedOnSwitch(section: CaseSection) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const pinAt = useRef<number | null>(null);
  const beforeSwitch = () => {
    const frame = frameRef.current;
    const strip = frame?.firstElementChild;
    if (!frame || !(strip instanceof HTMLElement)) return;
    /* `auto` where the row does not pin (held upright, phones): nothing to keep. */
    const stickyTop = Number.parseFloat(getComputedStyle(strip).top);
    const top = frame.getBoundingClientRect().top;
    if (Number.isFinite(stickyTop) && top <= stickyTop + 0.5) {
      pinAt.current = window.scrollY + top - stickyTop;
    }
  };
  useLayoutEffect(() => {
    const top = pinAt.current;
    if (top === null) return;
    pinAt.current = null;
    window.scrollTo({ top });
  }, [section]);
  /* No scroll anchoring on a case page. Swapping sections, the browser kept
     its anchor in place as the new section loaded in, and pulled the page
     away from the top the switch put it at, often to the very bottom. The
     anchor is picked across the whole document, so it is switched off there,
     for as long as the case page is open. */
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflowAnchor;
    root.style.overflowAnchor = "none";
    return () => {
      root.style.overflowAnchor = before;
    };
  }, []);
  return { frameRef, beforeSwitch };
}

export function CaseSectionTabs({
  caseId,
  section,
  children,
}: {
  caseId: string;
  section: CaseSection;
  children: ReactNode;
}) {
  const t = useTranslations();
  const router = useCaseRouter();
  const { frameRef, beforeSwitch } = useKeepPinnedOnSwitch(section);
  const switchTo = (value: string) => {
    if (!isCaseSection(value)) return;
    beforeSwitch();
    router.replace(caseSectionHref(caseId, value), { scroll: false });
  };

  if (!isNavSection(section)) {
    return (
      <div ref={frameRef} className={SECTION_FRAME}>
        <PinnedStrip>
          {/* `gap-1` and the transparent fill are the line TabsList's own
              metrics, so both rows land on the same grid. */}
          <nav
            aria-label={t(STRIP_LABEL)}
            className="inline-flex h-10 w-max min-w-full items-center justify-start gap-1"
          >
            {CASE_NAV_SECTIONS.map((item) => (
              <Link
                key={item.value}
                href={caseSectionHref(caseId, item.value)}
                className={STRIP_LINK}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </PinnedStrip>
        {children}
      </div>
    );
  }

  return (
    <Tabs ref={frameRef} value={section} onValueChange={switchTo} className={SECTION_FRAME}>
      <PinnedStrip>
        {/* The sections that fit stay in the row; the rest fold under More
            (owner, Sept 21), so nine destinations never scroll sideways. */}
        <OverflowTabsList
          aria-label={t(STRIP_LABEL)}
          value={section}
          onSelect={switchTo}
          className={STRIP_LIST}
          triggerClassName={STRIP_TRIGGER}
          items={CASE_NAV_SECTIONS.map((item) => ({
            value: item.value,
            label: item.label,
          }))}
        />
      </PinnedStrip>

      {/* Panels for the strip's own members only. An unlisted section never
          reaches here — it took the branch above. */}
      {CASE_NAV_SECTIONS.map((item) => (
        <TabsContent key={item.value} value={item.value} className="outline-none">
          {item.value === section ? children : null}
        </TabsContent>
      ))}
    </Tabs>
  );
}

export function SectionPending({ label }: { label: string }) {
  const t = useTranslations();
  return (
    <Empty className="border border-dashed border-border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <HourglassIcon aria-hidden />
        </EmptyMedia>
        <EmptyTitle className="text-title-s font-semibold">
          {t("caseSectionTabs_labelIsNotDesignedYet", { label })}
        </EmptyTitle>
        <EmptyDescription>{t("caseSectionTabs_theCaseHeaderIsInPlace")}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
