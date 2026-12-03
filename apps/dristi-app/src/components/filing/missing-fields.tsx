"use client";

/**
 * What is still empty on the screen, and the way to it.
 *
 * Every required `FormField` reports whether it is empty. The footer counts them ("3 fields
 * left") and the count is a button: pressed, each empty required
 * field shows the field error "Required" and the first is scrolled to and focused. The
 * section's panel reports its required documents not yet added the same way, so the
 * count reads "3 fields, 2 documents left", and pressing it marks those too; once the
 * fields are done, it opens the panel's list at the first document left (owner,
 * 2026-12-03). The
 * preview's "sections incomplete" rows open a section with `?missing=1`, which does the
 * same on arrival (owner, 2026-11-10).
 *
 * Nothing is marked before it is asked for, so a half-filled section does not open red.
 * The count is of the fields on screen: a branch not taken asks for nothing.
 *
 * A section opened to fix it (from Preview, or a link Preview gave) leads on to the next
 * unfinished section rather than the next one in the walk, and back to Preview once
 * nothing else is left; its Back returns to Preview (`useFixRoute`, owner 2026-11-30).
 */

import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

import { CountPill } from "@/components/filing/count-pill";
import { useFieldPolicy } from "@/components/filing/field-policy";
import { useCourtText } from "@/components/court/court-provider";
import { nextToFix } from "@/lib/filing/selectors";
import { getStep, stepFromPathname } from "@/lib/filing/steps";
import { useFiling } from "@/lib/filing/store";

/**
 * TEMPORARY (owner, 2026-11-10; brought to main for issue #82 on 2026-11-30): the
 * missing-fields guide in the single filing, on trial until the owner decides. Bulk
 * filing has its own checks under the fields and is unaffected.
 */
export const TRY_GUIDE_IN_SINGLE_FILING = true;

/** Where a section's footer leads while it is being fixed, instead of the walk. */
export type FixRoute = {
  next: { href: string; label: string };
  back: { href: string; label: string };
};

type MissingFields = {
  revealed: boolean;
  /** A beat after the reveal: the red halo has done its job and fades, the words stay. */
  settled: boolean;
  /** Where the footer's primary action goes instead of the walk's next step. */
  route: FixRoute | null;
  count: number;
  report: (id: string, empty: boolean | null) => void;
  reveal: () => void;
  /** Required documents not yet added, as the section's panel reports them. */
  documents: number;
  reportDocuments: (count: number, go: (() => void) | null, show?: (() => void) | null) => void;
  /** Open the panel at the first document left. */
  goToDocuments: () => void;
  /** Bring the panel into view where it fits beside the form, without leaving the fields. */
  showDocuments: () => void;
};

const Ctx = React.createContext<MissingFields | null>(null);

/** How long a field's red halo shows after the count is pressed, before it fades. */
const HALO_MS = 900;

/** A section's address that opens with its empty required fields marked. */
export function withMissing(href: string): string {
  return `${href}${href.includes("?") ? "&" : "?"}missing=1`;
}

/** Put the first empty required field in the middle of the screen, focused. */
function goToFirst() {
  const first = Array.from(document.querySelectorAll<HTMLElement>("[data-missing-field]")).find(
    (el) => el.getClientRects().length > 0,
  );
  if (!first) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  first.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
  // The field's own control, not the help button in its label: try the likeliest first.
  const control = [
    "input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled])",
    "[role=combobox]:not([disabled]), [role=radio]:not([disabled]), [role=checkbox]:not([disabled])",
    'button:not([disabled]), [tabindex]:not([tabindex="-1"])',
  ]
    .map((selector) => first.querySelector<HTMLElement>(selector))
    .find((el) => el !== null);
  control?.focus({ preventScroll: true });
}

function Provider({ children }: { children: React.ReactNode }) {
  const empties = React.useRef(new Set<string>());
  const [count, setCount] = React.useState(0);
  const [revealed, setRevealed] = React.useState(false);

  const report = React.useCallback((id: string, empty: boolean | null) => {
    const set = empties.current;
    const had = set.has(id);
    if (empty && !had) set.add(id);
    else if (!empty && had) set.delete(id);
    else return;
    setCount(set.size);
  }, []);

  const [settled, setSettled] = React.useState(false);
  const settle = React.useRef<number | undefined>(undefined);

  const [documents, setDocuments] = React.useState(0);
  const goDocuments = React.useRef<(() => void) | null>(null);
  const showDocs = React.useRef<(() => void) | null>(null);
  const reportDocuments = React.useCallback(
    (n: number, go: (() => void) | null, show: (() => void) | null = null) => {
      goDocuments.current = go;
      showDocs.current = show;
      setDocuments(n);
    },
    [],
  );
  const goToDocuments = React.useCallback(() => goDocuments.current?.(), []);
  const showDocuments = React.useCallback(() => showDocs.current?.(), []);

  const reveal = React.useCallback(() => {
    setRevealed(true);
    setSettled(false);
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => setSettled(true), HALO_MS);
    // After the errors render, so the scroll lands on the field as it will look.
    requestAnimationFrame(() => requestAnimationFrame(goToFirst));
  }, []);

  /*
   * Opened to fix what is missing (`?missing=1`): show what is left at once, and lead on to
   * the next fix. The flag stays in the address, so a reload keeps it; it is read from the
   * router, not `window.location`, which can still hold the previous address while the new
   * section renders. Shown once: in development the first run's frame is cancelled before
   * it fires.
   */
  const fixing = useSearchParams().has("missing");
  const shown = React.useRef(false);
  React.useEffect(() => {
    // Once the section's fields have reported themselves: some mount after a load.
    if (!fixing || shown.current || count === 0) return;
    const frame = requestAnimationFrame(() => {
      shown.current = true;
      reveal();
    });
    return () => cancelAnimationFrame(frame);
  }, [fixing, count, reveal]);

  const t = useTranslations();
  const courtText = useCourtText();
  const { draft, hrefFor } = useFiling();
  const pathname = usePathname();
  const current = stepFromPathname(pathname);
  const route = React.useMemo((): FixRoute | null => {
    if (!fixing) return null;
    const preview = hrefFor("preview");
    const back = { href: preview, label: t("missingFields_backToPreview") };
    const step = nextToFix(draft, current);
    const next = step
      ? {
          href: withMissing(hrefFor(step)),
          label: t("missingFields_nextToFix", { section: courtText(getStep(step).title) }),
        }
      : { href: preview, label: t("missingFields_continueToPreview") };
    return { next, back };
  }, [draft, current, fixing, hrefFor, t, courtText]);

  const value = React.useMemo(
    () => ({
      revealed,
      settled,
      route,
      count,
      report,
      reveal,
      documents,
      reportDocuments,
      goToDocuments,
      showDocuments,
    }),
    [
      revealed,
      settled,
      route,
      count,
      report,
      reveal,
      documents,
      reportDocuments,
      goToDocuments,
      showDocuments,
    ],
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

/** The footer's way on and back while a section is being fixed; `null` otherwise. */
export function useFixRoute(): FixRoute | null {
  return React.useContext(Ctx)?.route ?? null;
}

/**
 * A required field reporting itself. `empty` is `null` where the field can't tell (a
 * group of controls with no single value): it is then left out of the count.
 * Returns whether to show the field as missing now.
 */
export function useMissingField(empty: boolean | null): {
  missing: boolean;
  flagged: boolean;
  settled: boolean;
} {
  const ctx = React.useContext(Ctx);
  const id = React.useId();
  const report = ctx?.report;
  React.useEffect(() => {
    if (!report) return;
    report(id, empty);
    return () => report(id, null);
  }, [report, id, empty]);
  const missing = !!ctx && empty === true;
  return { missing, flagged: missing && ctx.revealed, settled: !!ctx?.settled };
}

/**
 * The section's panel reporting its required documents not yet added: `go` opens it at the
 * first of them, `show` only brings it into view beside the form. Both may change on every
 * render; the latest ones are used.
 */
export function useMissingDocuments(count: number, go: () => void, show: () => void): void {
  const report = React.useContext(Ctx)?.reportDocuments;
  const latest = React.useRef({ go, show });
  React.useEffect(() => {
    latest.current = { go, show };
  });
  React.useEffect(() => {
    if (!report) return;
    report(
      count,
      () => latest.current.go(),
      () => latest.current.show(),
    );
    return () => report(0, null, null);
  }, [report, count]);
}

/** What is left, as one phrase: fields first, then documents. */
function leftLabel(t: ReturnType<typeof useTranslations>, fields: number, documents: number) {
  const f = String(fields);
  const d = String(documents);
  if (!documents) {
    return fields === 1
      ? t("missingFields_oneFieldIncomplete")
      : t("missingFields_countFieldsIncomplete", { count: f });
  }
  if (!fields) {
    return documents === 1
      ? t("missingFields_oneDocumentLeft")
      : t("missingFields_countDocumentsLeft", { count: d });
  }
  if (fields === 1) {
    return documents === 1
      ? t("missingFields_oneFieldAndOneDocumentLeft")
      : t("missingFields_oneFieldAndCountDocumentsLeft", { documents: d });
  }
  return documents === 1
    ? t("missingFields_countFieldsAndOneDocumentLeft", { fields: f })
    : t("missingFields_countFieldsAndDocumentsLeft", { fields: f, documents: d });
}

/**
 * The section's count, floating above the footer, as the way to what it counts. Pressed,
 * everything left is marked at once, fields and documents alike (owner, 2026-12-03): the
 * page goes to the first empty field, and the panel comes into view beside it with its
 * missing documents marked. On a narrow screen the panel would cover the form, so its
 * Documents button is marked instead, and the panel opens once no field is left.
 */
export function MissingFieldsButton() {
  const t = useTranslations();
  const ctx = React.useContext(Ctx);
  if (!ctx || (ctx.count === 0 && ctx.documents === 0)) return null;
  const press = () => {
    ctx.reveal();
    if (ctx.count === 0) ctx.goToDocuments();
    else if (ctx.documents > 0) ctx.showDocuments();
  };
  return <CountPill onClick={press}>{leftLabel(t, ctx.count, ctx.documents)}</CountPill>;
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
