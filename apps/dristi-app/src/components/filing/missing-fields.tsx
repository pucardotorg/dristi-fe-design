"use client";

/**
 * What is still empty on the screen, and the way to it.
 *
 * Every required `FormField` reports whether it is empty. The footer counts them ("3
 * required fields still needed") and the count is a button: pressed, each empty required
 * field shows the field error "Required" and the first is scrolled to and focused. The
 * preview's "sections incomplete" rows open a section with `?missing=1`, which does the
 * same on arrival (owner, 2026-11-10).
 *
 * Nothing is marked before it is asked for, so a half-filled section does not open red.
 * The count is of the fields on screen: a branch not taken asks for nothing.
 *
 * Preview stays locked until every section is complete (`previewLocked`), so a section
 * opened to fix it, and the last section before Preview, lead on to the next unfinished
 * section rather than to the next one in the walk; once nothing is left, to Preview
 * (`useFixRoute`, owner 2026-11-30).
 */

import * as React from "react";
import { usePathname } from "next/navigation";
import { TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { useFieldPolicy } from "@/components/filing/field-policy";
import { useCourtText } from "@/components/court/court-provider";
import { nextToFix } from "@/lib/filing/selectors";
import { previewLocked } from "@/lib/filing/sign-readiness";
import { getStep, neighbours, stepFromPathname, type StepId } from "@/lib/filing/steps";
import { useFiling } from "@/lib/filing/store";
import type { FilingDraft } from "@/lib/filing/types";

/**
 * TEMPORARY (owner, 2026-11-10; brought to main for issue #82 on 2026-11-30): the
 * missing-fields guide in the single filing, on trial until the owner decides. Bulk
 * filing has its own checks under the fields and is unaffected.
 */
export const TRY_GUIDE_IN_SINGLE_FILING = true;

/** Where a section's primary action goes instead of the next step in the walk. */
export type FixRoute =
  | { kind: "next"; href: string; label: string }
  | { kind: "preview"; href: string; label: string }
  /** Only this section is left: pressing it marks what is still empty here. */
  | { kind: "blocked"; label: string; reveal: () => void };

type MissingFields = {
  revealed: boolean;
  /** Where the footer's primary action goes instead of the walk's next step. */
  route: FixRoute | null;
  count: number;
  report: (id: string, empty: boolean | null) => void;
  reveal: () => void;
};

const Ctx = React.createContext<MissingFields | null>(null);

/** A section's address that opens with its empty required fields marked. */
export function withMissing(href: string): string {
  return `${href}${href.includes("?") ? "&" : "?"}missing=1`;
}

/** Where to send someone who reached a locked Preview or Sign: the first unfinished section. */
export function firstToFixHref(draft: FilingDraft, hrefFor: (step: StepId) => string): string {
  const step = nextToFix(draft, null);
  return step ? withMissing(hrefFor(step)) : hrefFor("preview");
}

/** Put the first empty required field in the middle of the screen, focused. */
function goToFirst() {
  const first = Array.from(document.querySelectorAll<HTMLElement>("[data-missing-field]")).find(
    (el) => el.getClientRects().length > 0,
  );
  if (!first) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  first.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
  const control = first.querySelector<HTMLElement>(
    'input:not([type=hidden]):not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])',
  );
  control?.focus({ preventScroll: true });
}

function Provider({ children }: { children: React.ReactNode }) {
  const empties = React.useRef(new Set<string>());
  const [count, setCount] = React.useState(0);
  const [revealed, setRevealed] = React.useState(false);
  const [fixing, setFixing] = React.useState(false);

  const report = React.useCallback((id: string, empty: boolean | null) => {
    const set = empties.current;
    const had = set.has(id);
    if (empty && !had) set.add(id);
    else if (!empty && had) set.delete(id);
    else return;
    setCount(set.size);
  }, []);

  const reveal = React.useCallback(() => {
    setRevealed(true);
    // After the errors render, so the scroll lands on the field as it will look.
    requestAnimationFrame(() => requestAnimationFrame(goToFirst));
  }, []);

  // Opened from the preview's list of incomplete sections: show what is left at once.
  // Read once and kept: the effect runs twice in development, and the first run tidies
  // the address.
  const arrived = React.useRef<boolean | null>(null);
  React.useEffect(() => {
    const url = new URL(window.location.href);
    arrived.current ??= url.searchParams.has("missing");
    if (!arrived.current) return;
    if (url.searchParams.has("missing")) {
      url.searchParams.delete("missing");
      window.history.replaceState(window.history.state, "", url);
    }
    // A frame on, once the section's fields have reported themselves.
    const frame = requestAnimationFrame(() => {
      setFixing(true);
      reveal();
    });
    return () => cancelAnimationFrame(frame);
  }, [reveal]);

  const t = useTranslations();
  const courtText = useCourtText();
  const { draft, hrefFor } = useFiling();
  const pathname = usePathname();
  const current = stepFromPathname(pathname);
  const route = React.useMemo((): FixRoute | null => {
    const locked = previewLocked(draft);
    const walkNext = current ? neighbours(current).next : null;
    const nextIsLocked = locked && (walkNext === "preview" || walkNext === "sign");
    if (!fixing && !nextIsLocked) return null;
    const step = nextToFix(draft, current);
    if (step) {
      const section = courtText(getStep(step).title);
      return {
        kind: "next",
        href: withMissing(hrefFor(step)),
        label: t("missingFields_nextToFix", { section }),
      };
    }
    const label = t("missingFields_continueToPreview");
    return locked
      ? { kind: "blocked", label, reveal }
      : { kind: "preview", href: hrefFor("preview"), label };
  }, [draft, current, fixing, hrefFor, t, courtText, reveal]);

  const value = React.useMemo(
    () => ({ revealed, route, count, report, reveal }),
    [revealed, route, count, report, reveal],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Around a filing's sections; a fresh count and an unrevealed screen per section. */
export function MissingFieldsProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // A host (bulk filing) has its own checks under the fields; the trial is the single filing's.
  const host = useFieldPolicy();
  if (host || !TRY_GUIDE_IN_SINGLE_FILING) return <>{children}</>;
  return <Provider key={pathname}>{children}</Provider>;
}

export function useMissingFields() {
  return React.useContext(Ctx);
}

/**
 * The footer's way on while Preview is locked: from a section opened to fix it, or from the
 * last section before Preview. `null` where the walk's own next step is right.
 */
export function useFixRoute(): FixRoute | null {
  return React.useContext(Ctx)?.route ?? null;
}

/**
 * A required field reporting itself. `empty` is `null` where the field can't tell (a
 * group of controls with no single value): it is then left out of the count.
 * Returns whether to show the field as missing now.
 */
export function useMissingField(empty: boolean | null): { missing: boolean; flagged: boolean } {
  const ctx = React.useContext(Ctx);
  const id = React.useId();
  const report = ctx?.report;
  React.useEffect(() => {
    if (!report) return;
    report(id, empty);
    return () => report(id, null);
  }, [report, id, empty]);
  const missing = !!ctx && empty === true;
  return { missing, flagged: missing && ctx.revealed };
}

/** The footer's count, as the way to what it counts. */
export function MissingFieldsButton() {
  const t = useTranslations();
  const ctx = React.useContext(Ctx);
  if (!ctx || ctx.count === 0) return null;
  return (
    <Button type="button" variant="ghost" onClick={ctx.reveal} className="text-muted-foreground">
      {/* Preview's "sections incomplete" control, so the two read as one thing. */}
      <TriangleAlertIcon data-icon="inline-start" aria-hidden />
      {ctx.count === 1
        ? t("missingFields_oneRequiredFieldStillNeeded")
        : t("missingFields_countRequiredFieldsStillNeeded", { count: String(ctx.count) })}
    </Button>
  );
}

/**
 * Whether a field's one control is empty, read from its `value`, so most fields need
 * nothing passed. `null` when the child is not a single control with a string value.
 */
export function inferEmpty(children: React.ReactNode): boolean | null {
  const only = React.Children.toArray(children);
  if (only.length !== 1 || !React.isValidElement(only[0])) return null;
  const v = (only[0].props as { value?: unknown }).value;
  return typeof v === "string" ? v.trim() === "" : null;
}
