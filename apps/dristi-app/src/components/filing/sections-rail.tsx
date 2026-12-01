"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CheckIcon,
  ChevronRightIcon,
  CircleDashedIcon,
  FilesIcon,
  LockIcon,
  PanelLeftOpenIcon,
} from "lucide-react";

import { readyForSigning } from "@/lib/filing/case-esign";
import { caseFilingErrorMessage } from "@/lib/filing/data/cases-api";
import { draftProgress, sectionState, type SectionState } from "@/lib/filing/selectors";
import { signsOnBackend } from "@/lib/filing/signing-package";
import { FILING_STEPS, stepFromPathname, stepGroups, type FilingStep } from "@/lib/filing/steps";
import { useFiling } from "@/lib/filing/store";
import type { ValidationError } from "@/lib/filing/validation";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { notify } from "@/components/feedback";
import { MissingDetailsDialog } from "@/components/filing/missing-details-dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { TOP_BAR_HEIGHT, useFilingChrome } from "@/components/filing/chrome";
import { useFieldPolicy, type HostStep } from "@/components/filing/field-policy";
import { useLeaveBlocked } from "@/components/filing/leave-guard";
import { UploadedCountBadge, UploadedDocsDrawer } from "@/components/filing/uploaded-docs-drawer";
import { useCourtText } from "@/components/court/court-provider";
import { withMissing } from "@/components/filing/missing-fields";
import { SectionsToFinishList, useFinishTitle } from "@/components/filing/sections-to-finish";
import { useTranslations } from "next-intl";

/**
 * A row in the rail. `Button` is the DS control that already meets the 40px metric, so
 * rows are 40px tall rather than the 32px of `SidebarMenuButton` and need no hit-area
 * patch. The current step takes the rail's own brand tint, which is also what colours its
 * icon — "you are here" is one cue, not two competing ones.
 */
export const RAIL_ROW = "h-10 w-full justify-start gap-2 px-2 font-normal";
export const RAIL_ROW_ACTIVE =
  "bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground";
const ROW = RAIL_ROW;
const ROW_ACTIVE = RAIL_ROW_ACTIVE;

/**
 * Steps listed for orientation with no screen behind them. They keep full contrast — a
 * 50% label is not a readable one — and stay focusable, so the note saying where that
 * work actually happens is reachable by keyboard rather than by hover alone.
 */
const ROW_PLACEHOLDER = "text-muted-foreground";

/** Where each listed-but-screenless step is really carried out. */
function useActiveStep(): FilingStep | undefined {
  const pathname = usePathname();
  const id = stepFromPathname(pathname);
  return FILING_STEPS.find((s) => !s.placeholder && s.id === id);
}

/** The steps this draft shows, in the rail's groups; a host may leave some out. */
function useShownGroups() {
  const { steps } = useFiling();
  return stepGroups()
    .map((g) => ({ ...g, steps: g.steps.filter((s) => steps.includes(s.id)) }))
    .filter((g) => g.steps.length > 0);
}

/**
 * What a host's checks found in a section (bulk filing), in place of its progress mark:
 * the count is what is left to do there.
 */
function IssueMark({ count }: { count: number }) {
  const t = useTranslations();
  return (
    <Badge variant="warning" className="ml-auto shrink-0 tabular-nums">
      {count}
      <span className="sr-only"> {t("sectionsRail_toFix")}</span>
    </Badge>
  );
}

/* ───────────────────────────── Rows ────────────────────────────────── */

/**
 * Where a section stands, at the end of its row — supporting information, so it stays
 * small and quiet: a check for done, a dashed ring for started, nothing for untouched.
 * The shape carries the meaning and the words are there for a screen reader, so colour
 * is never the only cue.
 */
export function SectionMark({ state }: { state: SectionState }) {
  const t = useTranslations();
  if (state === "untouched") return null;
  return state === "done" ? (
    <>
      <CheckIcon aria-hidden className="ml-auto text-success-ink" />
      <span className="sr-only">{t("sectionsRail_complete")}</span>
    </>
  ) : (
    <>
      <CircleDashedIcon aria-hidden className="ml-auto text-muted-foreground" />
      <span className="sr-only">{t("sectionsRail_inProgress")}</span>
    </>
  );
}

/**
 * Opening Sign from the rail. On a draft signed on its backend case, Sign needs the case
 * checked first, exactly as "Continue to sign" does on Preview: the person stays on their
 * step while that runs, and an incomplete filing lists what is missing here instead of
 * opening Sign. `null` where Sign opens as a plain link.
 */
type SignEntry = {
  opening: boolean;
  open: (href: string, done: () => void) => void;
};

function useSignEntry(): {
  entry: SignEntry | null;
  problems: ValidationError[] | null;
  closeProblems: () => void;
} {
  const router = useRouter();
  const { draft } = useFiling();
  const [opening, setOpening] = React.useState(false);
  const [problems, setProblems] = React.useState<ValidationError[] | null>(null);
  const caseId = signsOnBackend(draft) ? draft.caseId : undefined;

  const open = React.useCallback(
    (href: string, done: () => void) => {
      if (!caseId || opening) return;
      setOpening(true);
      readyForSigning(caseId)
        .then((ready) => {
          done();
          if (ready.kind === "incomplete") setProblems(ready.problems);
          else router.push(href);
        })
        // Preview shows the same message under its footer; the rail has no footer of its own.
        .catch((error: unknown) => notify.error(caseFilingErrorMessage(error)))
        .finally(() => setOpening(false));
    },
    [caseId, opening, router],
  );

  return {
    entry: caseId ? { opening, open } : null,
    problems,
    closeProblems: () => setProblems(null),
  };
}

function StepRow({
  step,
  active,
  onNavigate,
  signEntry,
}: {
  step: FilingStep;
  active: boolean;
  onNavigate: () => void;
  signEntry: SignEntry | null;
}) {
  const t = useTranslations();
  const courtText = useCourtText();
  const { draft, hrefFor } = useFiling();
  const blocked = useLeaveBlocked();
  const issues = useFieldPolicy()?.countFor(step.id) ?? 0;
  const Icon = step.icon;

  /*
   * Locked rows: Sign until the filing is complete (issue #82), and Pay fees, which has no
   * screen of its own and is paid on Sign once everyone has signed. The row goes nowhere,
   * but pressing it (mouse, touch or keyboard) opens why, beside the row, with the way on.
   * While Sign is locked, both list what is left, each a link that opens the section with
   * its empty fields marked: the answer where the question is asked, rather than a trip to
   * Preview (UX review, owner 2026-12-01). A hover tooltip would leave touch users with a
   * row that silently does nothing, and a modal would put a second Preview over the form.
   */
  const finishTitle = useFinishTitle();
  const signLocked = signStepLocked(draft);
  if ((step.id === "sign" && !active && signLocked) || step.placeholder) {
    const left = signLocked ? incompleteSections(draft) : [];
    const sign = hrefFor("sign");
    const preview = hrefFor("preview");
    const go = (to: string) => (event: React.MouseEvent) => {
      if (blocked(to)) {
        event.preventDefault();
        return;
      }
      onNavigate();
    };
    return (
      <li>
        <Popover>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" className={cn(ROW, ROW_PLACEHOLDER)}>
              <Icon aria-hidden />
              <span className="min-w-0 truncate">{courtText(step.title)}</span>
              <LockIcon aria-hidden className="ml-auto" />
              <span className="sr-only">{t("sectionsRail_locked")}</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent side="top" align="start" collisionPadding={16} className="w-72 gap-2 p-2">
            <PopoverHeader className="px-2 pt-2">
              {/* Answer what was pressed: Pay fees speaks to fees first. */}
              <PopoverTitle className="text-body-compact font-semibold">
                {step.placeholder
                  ? t("sectionsRail_feesArePaidAfterSigning")
                  : finishTitle(left.length)}
              </PopoverTitle>
              {step.placeholder && left.length > 0 ? (
                <PopoverDescription>{finishTitle(left.length)}</PopoverDescription>
              ) : null}
            </PopoverHeader>
            {left.length > 0 ? (
              <SectionsToFinishList
                sections={left.map((id) => ({
                  key: id,
                  title: courtText(getStep(id).title),
                  href: withMissing(hrefFor(id)),
                }))}
                onNavigate={(to) => {
                  if (blocked(to)) return true;
                  onNavigate();
                }}
              />
            ) : null}
            <Button asChild variant="outline" size="sm" className="m-2 mt-1 self-start">
              {left.length > 0 ? (
                <Link href={preview} onClick={go(preview)}>
                  {t("sectionsRail_openPreview")}
                </Link>
              ) : (
                <Link href={sign} onClick={go(sign)}>
                  {t("sectionsRail_goToSign", { step: courtText(getStep("sign").title) })}
                </Link>
              )}
            </Button>
          </PopoverContent>
        </Popover>
      </li>
    );
  }

  const href = hrefFor(step.id);
  const opensSign = step.id === "sign" && !active ? signEntry : null;

  const row = (
    <Button asChild variant="ghost" className={cn(ROW, active && ROW_ACTIVE)}>
      <Link
        href={href}
        onClick={(event) => {
          // Sign registers a guard: leaving that step voids the signatures collected on
          // it, so the rail asks before it follows the link rather than after.
          if (blocked(href)) {
            event.preventDefault();
            return;
          }
          if (opensSign) {
            event.preventDefault();
            opensSign.open(href, onNavigate);
            return;
          }
          onNavigate();
        }}
        aria-current={active ? "page" : undefined}
        aria-busy={opensSign?.opening || undefined}
      >
        <Icon aria-hidden className={active ? undefined : "text-muted-foreground"} />
        <span className="min-w-0 truncate">{courtText(step.title)}</span>
        {opensSign?.opening ? (
          <>
            <Spinner aria-hidden className="ml-auto text-muted-foreground" />
            <span className="sr-only">{t("sectionsRail_checkingTheFiling")}</span>
          </>
        ) : issues ? (
          <IssueMark count={issues} />
        ) : (
          <SectionMark state={sectionState(draft, step.id)} />
        )}
      </Link>
    </Button>
  );

  return <li>{row}</li>;
}

/** A host's own step (`FieldPolicy.hostSteps`), in the same row as a section. */
function HostStepRow({ step, onNavigate }: { step: HostStep; onNavigate: () => void }) {
  const t = useTranslations();
  const Icon = step.icon;
  if (step.disabled) {
    return (
      <li>
        <Button
          type="button"
          variant="ghost"
          aria-disabled="true"
          className={cn(ROW, ROW_PLACEHOLDER)}
        >
          <Icon aria-hidden />
          <span className="min-w-0 truncate">{step.title}</span>
          <span className="sr-only">{t("sectionsRail_notReachedYet")}</span>
        </Button>
      </li>
    );
  }
  return (
    <li>
      <Button asChild variant="ghost" className={cn(ROW, step.active && ROW_ACTIVE)}>
        <Link href={step.href} onClick={onNavigate} aria-current={step.active ? "page" : undefined}>
          <Icon aria-hidden className={step.active ? undefined : "text-muted-foreground"} />
          <span className="min-w-0 truncate">{step.title}</span>
          {step.done ? <SectionMark state="done" /> : null}
        </Link>
      </Button>
    </li>
  );
}

function DocsRow({ onOpen }: { onOpen: () => void }) {
  const t = useTranslations();
  return (
    <Button type="button" variant="ghost" onClick={onOpen} aria-haspopup="dialog" className={ROW}>
      <FilesIcon aria-hidden className="text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate text-left">
        {t("sectionsRail_viewUploadedDocuments")}
      </span>
      <UploadedCountBadge />
    </Button>
  );
}

/* ───────────────────────────── Rail body ───────────────────────────── */

function StepList({
  onNavigate,
  onOpenDocs,
  signEntry,
}: {
  onNavigate: () => void;
  onOpenDocs: () => void;
  signEntry: SignEntry | null;
}) {
  const t = useTranslations();
  const courtText = useCourtText();
  const active = useActiveStep();
  const policy = useFieldPolicy();
  const host = policy?.hostSteps;
  // A host showing only what it flagged lists only the sections with something open
  // (and the one on screen); a group left empty goes with them.
  const groups = useShownGroups()
    .map((g) =>
      (policy?.focusRail ?? policy?.focus)
        ? {
            ...g,
            steps: g.steps.filter(
              (s) => policy.countFor(s.id) > 0 || active?.id === s.id || !!policy.fixedStep?.(s.id),
            ),
          }
        : g,
    )
    .filter((g) => g.steps.length);

  return (
    <nav aria-label={t("sectionsRail_filingSections")} className="flex flex-col gap-4 px-2">
      {(policy?.focusRail ?? policy?.focus) ? null : (
        <ul className="flex w-full flex-col gap-1">
          <li>
            <DocsRow onOpen={onOpenDocs} />
          </li>
        </ul>
      )}

      {groups.map((g) => (
        <div key={g.group} className="flex w-full flex-col gap-1">
          <h2 className="px-2 text-caption font-medium text-muted-foreground">
            {courtText(g.group)}
          </h2>
          <ul className="flex flex-col gap-1">
            {g.steps.map((s) => (
              <StepRow
                key={s.id}
                step={s}
                active={active?.id === s.id}
                onNavigate={onNavigate}
                signEntry={signEntry}
              />
            ))}
          </ul>
        </div>
      ))}

      {host?.steps.length ? (
        <div className="flex w-full flex-col gap-1">
          <h2 className="px-2 text-caption font-medium text-muted-foreground">{host.group}</h2>
          <ul className="flex flex-col gap-1">
            {host.steps.map((s) => (
              <HostStepRow key={s.id} step={s} onNavigate={onNavigate} />
            ))}
          </ul>
        </div>
      ) : null}
    </nav>
  );
}

function ProgressBlock() {
  const t = useTranslations();
  const { draft, steps } = useFiling();
  const progress = draftProgress(draft);
  // Progress runs to signing and paying; a host that does those elsewhere (bulk filing)
  // shows its own state on the rows instead of a bar that could never fill.
  if (!steps.includes("sign")) return null;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-caption">
        <span className="font-medium text-foreground">{t("sectionsRail_progress")}</span>
        <span className="tabular-nums text-muted-foreground">{progress}%</span>
      </div>
      <Progress value={progress} aria-label={t("sectionsRail_filingProgress")} className="h-1.5" />
    </div>
  );
}

/* ───────────────────────────── Rail ────────────────────────────────── */

/**
 * The filing's own navigation: progress, the uploaded documents, and every section
 * grouped as in the court form.
 *
 * Composed from primitives rather than the DS `Sidebar` on purpose — the app's main nav
 * is already a `Sidebar`, and its provider owns ⌘B and the `sidebar_state` cookie for the
 * whole page, so a second provider would toggle two rails at once.
 *
 * It does not collapse. The main nav already collapses, and a screen where three separate
 * surfaces can each be open or shut asks the person to manage the furniture instead of the
 * filing (owner, 2026-08-18). From `lg` up it is a fixed column; narrower than that there
 * is no width for it, so it becomes a sheet opened from the "Sections" button.
 */
export function SectionsRail() {
  const t = useTranslations();
  const { sectionsSheetOpen, setSectionsSheetOpen } = useFilingChrome();
  const [docsOpen, setDocsOpen] = React.useState(false);
  const closeSheet = () => setSectionsSheetOpen(false);
  const router = useRouter();
  const { draft, hrefFor } = useFiling();
  // Owned here, not by the row, so the dialog outlives the phone sheet the row sits in.
  const { entry: signEntry, problems, closeProblems } = useSignEntry();

  return (
    <>
      <aside
        aria-label={t("sectionsRail_sections")}
        style={{ top: TOP_BAR_HEIGHT, height: `calc(100svh - ${TOP_BAR_HEIGHT})` }}
        className="sticky hidden w-72 shrink-0 flex-col self-start overflow-y-auto border-r border-hairline bg-sidebar lg:pointer-fine:flex lg:landscape:flex"
      >
        <div className="flex flex-col gap-3 px-4 py-4">
          <span className="text-body font-medium text-foreground">
            {t("sectionsRail_sections")}
          </span>
          <ProgressBlock />
        </div>

        <div className="pb-4">
          <StepList
            onNavigate={() => undefined}
            onOpenDocs={() => setDocsOpen(true)}
            signEntry={signEntry}
          />
        </div>
      </aside>

      <Sheet open={sectionsSheetOpen} onOpenChange={setSectionsSheetOpen}>
        <SheetContent side="left" className="w-full overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="text-title-s font-semibold">
              {t("sectionsRail_sections")}
            </SheetTitle>
            <SheetDescription className="text-body-compact">
              {t("sectionsRail_everyPartOfThisFilingIn")}
            </SheetDescription>
          </SheetHeader>
          <div className="px-4">
            <ProgressBlock />
          </div>
          <div className="pb-6">
            <StepList
              onNavigate={closeSheet}
              onOpenDocs={() => {
                closeSheet();
                setDocsOpen(true);
              }}
              signEntry={signEntry}
            />
          </div>
        </SheetContent>
      </Sheet>

      <UploadedDocsDrawer open={docsOpen} onOpenChange={setDocsOpen} />

      <MissingDetailsDialog
        problems={problems}
        draft={draft}
        onClose={closeProblems}
        onGoTo={(step) => router.push(hrefFor(step))}
      />
    </>
  );
}

/**
 * Opens the rail wherever it is a sheet rather than a column: below `lg`, and on an
 * upright tablet of any width, where the main nav, an 18rem rail and the form would
 * share 1024px three ways.
 *
 * A slim bar on the form's own canvas, not a lone button on a white strip: it reads as
 * where you are in the filing (the step count) and as something that opens (the panel
 * glyph and the chevron), the same pair the case file's Browse bar uses.
 */
export function SectionsTrigger() {
  const t = useTranslations();
  const { sectionsSheetOpen, setSectionsSheetOpen } = useFilingChrome();
  const active = useActiveStep();
  const hostSteps = useFieldPolicy()?.hostSteps?.steps ?? [];
  const walked = [
    ...useShownGroups()
      .flatMap((g) => g.steps)
      .filter((s) => !s.placeholder)
      .map((s) => s.id),
    ...hostSteps.map((s) => s.id),
  ];
  const here = active?.id ?? hostSteps.find((s) => s.active)?.id;
  const position = here ? walked.indexOf(here) + 1 : 0;

  // The trigger sticks under the top bar so a thumb never has to scroll back up for it.
  // On the phone form it shrinks to its icon while the page rests and grows back the
  // moment a scroll or focus asks for it, reclaiming a scarce line; tablets keep the full
  // button (`sm:`), since they have the width to spare (owner, 2026-09-29).
  const marker = React.useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = React.useState(false);
  const [scrolling, setScrolling] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const measure = () => {
      const el = marker.current;
      const band = el?.nextElementSibling;
      if (el && band) {
        setStuck(el.getBoundingClientRect().top < parseFloat(getComputedStyle(band).top));
      }
    };
    const onScroll = () => {
      measure();
      setScrolling(true);
      clearTimeout(timer);
      timer = setTimeout(() => setScrolling(false), 1400);
    };
    measure();
    // Scroll events do not bubble; the filing form scrolls in its own pane, not the
    // window, so listen in the capture phase to catch whichever pane actually moves.
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", measure, { passive: true });
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", measure);
      clearTimeout(timer);
    };
  }, []);
  // Collapse only when it is stuck and the page is at rest; any scroll, focus or the open
  // sheet keeps it full. `sm:` overrides the collapse, so tablets never shrink.
  const shrink = stuck && !scrolling && !focused && !sectionsSheetOpen;

  return (
    <>
      {/* Sentinel for `measure`: once it scrolls above the sticky offset, the bar is stuck. */}
      <div ref={marker} className="h-0" aria-hidden />
      {/* The bar is transparent and click-through, so only the button is opaque: content
          shows beside the collapsed icon and flows right under the button, never behind a
          band. The one exception is the full-bleed canvas fill below, which covers just the
          gap up to the top bar so that space reads as the page rather than letting a strip of
          content peek through. The gap sits inside the sticky box, so it is identical resting
          or stuck — the button holds its place instead of jumping up to touch the bar. */}
      <div
        style={{ top: TOP_BAR_HEIGHT }}
        className="pointer-events-none sticky z-20 px-6 lg:pointer-fine:hidden lg:landscape:hidden"
      >
        <div aria-hidden className="-mx-6 h-4 bg-muted dark:bg-background" />
        {/* One button that morphs its own width: full-width on the phone form, easing down
            to its icon while the page rests and back on scroll. The label clips in place,
            so the button keeps its full accessible name collapsed. Tablets keep the full
            button (`sm:w-auto`), since they have the width to spare. */}
        <Button
          type="button"
          variant="outline"
          aria-haspopup="dialog"
          aria-expanded={sectionsSheetOpen}
          onClick={() => setSectionsSheetOpen(true)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          className={cn(
            "pointer-events-auto justify-start gap-0 overflow-hidden bg-card shadow-raised transition-[width] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none sm:w-auto",
            shrink ? "w-12" : "w-full",
          )}
        >
          <PanelLeftOpenIcon aria-hidden />
          <span className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden whitespace-nowrap pl-2">
            {t("sectionsRail_sections")}
            {position ? (
              <span className="ml-auto pl-3 text-caption font-normal tabular-nums text-muted-foreground">
                {t("sectionsRail_stepPositionOfLength", {
                  position: String(position),
                  length: String(walked.length),
                })}
              </span>
            ) : null}
            <ChevronRightIcon aria-hidden className="text-muted-foreground" />
          </span>
        </Button>
      </div>
    </>
  );
}
