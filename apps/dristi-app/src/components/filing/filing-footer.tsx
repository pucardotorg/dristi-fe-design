"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useFieldPolicy } from "@/components/filing/field-policy";
import {
  MissingFieldsButton,
  useFixRoute,
  useMissingFields,
} from "@/components/filing/missing-fields";
import { useInCorrection } from "@/components/filing/posture";
import { SavingIndicator } from "@/components/filing/saving-indicator";

/**
 * Sticky action bar under every filing screen: Back on the left, save state and the one
 * primary action on the right. Pass either `backHref`/`continueHref` (links) or
 * `onBack`/`onContinue` (handlers — used when a screen must validate first).
 */
export function FilingFooter({
  backHref,
  onBack,
  backLabel = "Back",
  continueHref,
  onContinue,
  continueLabel = "Continue",
  continueDisabled = false,
  continueBlocked = false,
  continueHint,
  continueVariant = "default",
  showSaveState = true,
  leading,
  status,
  pill,
  extra,
  stackExtra = false,
  noContinue = false,
  className,
}: {
  backHref?: string;
  onBack?: () => void;
  backLabel?: string;
  continueHref?: string;
  onContinue?: () => void;
  continueLabel?: string;
  continueDisabled?: boolean;
  /**
   * The step is not ready but the action stays focusable and clickable so pressing it can
   * explain why (aria-disabled + dimmed). Use with `onContinue`.
   */
  continueBlocked?: boolean;
  /**
   * Why it is not ready, on the control itself rather than as a sentence beside it — on
   * hover and on focus (owner, 2026-09-24). It needs `continueBlocked`, because a
   * `disabled` button fires no pointer events and would never show it.
   */
  continueHint?: string;
  /** "outline" when another control on the screen is the focal action (ration teal). */
  continueVariant?: "default" | "outline";
  showSaveState?: boolean;
  /** Left-side status (e.g. "3 required documents still needed"); replaces Back's slot when Back is absent. */
  leading?: React.ReactNode;
  /** A right-side statement about the step ("2 sections incomplete"), where the save
   *  state sits. On a phone it joins the status line above the buttons. */
  status?: React.ReactNode;
  /**
   * What is left on the step, as a `CountPill`: it floats above the footer's right end, in
   * view however far the screen scrolls, rather than crowding the footer (owner, 2026-12-03).
   * A section's empty-field count goes here on its own.
   */
  pill?: React.ReactNode;
  /** Extra controls (buttons) between the save state and the primary action. */
  extra?: React.ReactNode;
  /**
   * On a phone, give `extra` a full-width row of its own under the primary, with Back
   * last, instead of sharing Back's row. For an extra whose label is a sentence ("Continue
   * with 10 complete"), which spilled out of a half-width button (bulk audit, round 3).
   */
  stackExtra?: boolean;
  /** No primary at all: a step whose choice is made in the page itself (a set of cards). */
  noContinue?: boolean;
  className?: string;
}) {
  /*
   * A correction round is not a walk through the filing: there is no Back / Continue,
   * and the one primary action is "Submit corrections to scrutiny" in the queue footer
   * (brief D14 — ration teal). So the walking footer stands down.
   */
  const inCorrection = useInCorrection();
  // What is still empty on the screen, as the way to it, in the floating pill.
  const missingFields = useMissingFields();
  if (
    missingFields &&
    (missingFields.count > 0 || missingFields.documents > 0) &&
    pill === undefined
  ) {
    pill = <MissingFieldsButton />;
  }
  // A section opened to fix it leads to the next fix, and back to Preview (`useFixRoute`).
  const fix = useFixRoute();
  if (fix) {
    continueHref = fix.next.href;
    continueLabel = fix.next.label;
    continueDisabled = false;
    continueBlocked = false;
    continueHint = undefined;
    onContinue = undefined;
    backHref = fix.back.href;
    backLabel = fix.back.label;
    onBack = undefined;
  }

  // A host can send the primary action somewhere else (`FieldPolicy.next`).
  const policy = useFieldPolicy();
  const hostNext = policy?.next ?? null;
  const hold = policy?.holdContinue ?? null;
  if (hostNext) {
    continueHref = hostNext.href;
    continueLabel = hostNext.label;
    continueDisabled = false;
    continueBlocked = false;
    onContinue = undefined;
    if (hostNext.status !== undefined) status = hostNext.status;
  }
  if (hold) {
    continueBlocked = true;
    continueHint = hold;
    continueHref = undefined;
    onContinue = undefined;
  }
  const back = policy?.noBack ? null : backHref !== undefined ? (
    <Button asChild variant="outline" size="lg">
      <Link href={backHref}>
        <ArrowLeftIcon data-icon="inline-start" aria-hidden />
        {backLabel}
      </Link>
    </Button>
  ) : onBack ? (
    <Button type="button" variant="outline" size="lg" onClick={onBack}>
      <ArrowLeftIcon data-icon="inline-start" aria-hidden />
      {backLabel}
    </Button>
  ) : null;

  const blockedPrimary = (
    <Button
      type="button"
      size="lg"
      variant={continueVariant}
      onClick={onContinue}
      aria-disabled
      className="opacity-50"
    >
      {continueLabel}
      <ArrowRightIcon data-icon="inline-end" aria-hidden />
    </Button>
  );

  const primary = noContinue ? null : continueBlocked && continueHint ? (
    /* Radix opens it on focus as well as hover, and describes the button with it while
         it is open, so a keyboard reader hears the reason on the way past. */
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{blockedPrimary}</TooltipTrigger>
        <TooltipContent side="top">{continueHint}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  ) : continueHref !== undefined && !continueDisabled ? (
    <Button asChild size="lg" variant={continueVariant}>
      <Link href={continueHref}>
        {continueLabel}
        <ArrowRightIcon data-icon="inline-end" aria-hidden />
      </Link>
    </Button>
  ) : (
    <Button
      type="button"
      size="lg"
      variant={continueVariant}
      onClick={onContinue}
      disabled={continueDisabled}
      aria-disabled={continueDisabled || continueBlocked || undefined}
      className={cn(continueBlocked && "opacity-50")}
    >
      {continueLabel}
      <ArrowRightIcon data-icon="inline-end" aria-hidden />
    </Button>
  );

  if (inCorrection) return null;

  const hasStatusLine = Boolean(leading || status || pill || showSaveState);
  // A phone's status line: what leads the step, or its count, then its statement.
  const phoneLeft = leading ?? pill ?? status;
  const phoneRight = phoneLeft !== status ? status : null;

  return (
    <footer
      className={cn(
        "sticky bottom-0 z-30 border-t border-hairline bg-card px-6 pt-3 pb-[calc(--spacing(3)+env(safe-area-inset-bottom))] sm:pb-3",
        className,
      )}
    >
      {pill ? (
        /* From `sm` it floats; on a phone it would sit over the form while it scrolls, so
           it takes the footer's status line there instead, which has room for it. */
        <div className="pointer-events-none absolute right-6 bottom-full mb-3 hidden sm:flex [&>*]:pointer-events-auto">
          {pill}
        </div>
      ) : null}
      {/* Phone: the actions stack, as every dialog footer in the product does below
          `sm`: the primary action on top at full width, Back under it. A second
          control (Print) shares Back's row half and half. What the step has to say
          sits on one quiet line above them. */}
      <div className="flex flex-col gap-2 sm:hidden">
        {hasStatusLine ? (
          /* One quiet line. The save state always sits on the right (owner, Sept 22):
             alone, or closing the line after the step's own statement on the left. At
             the 14px floor, as on wider screens: a count is read, not metadata. */
          <div
            className={cn(
              "flex justify-between gap-3 text-body-compact [&_*]:text-body-compact",
              // Two statements don't fit one phone line side by side: they stack.
              phoneLeft && phoneRight ? "flex-col items-start gap-1" : "items-center",
            )}
          >
            {phoneLeft ? (
              <>
                {/* The count sits in the line here, so it drops its floating lift. */}
                <div className="min-w-0 [&>button]:shadow-none">{phoneLeft}</div>
                <div className="flex shrink-0 items-center gap-3">
                  {phoneRight}
                  {showSaveState ? <SavingIndicator /> : null}
                </div>
              </>
            ) : (
              <span className="ml-auto flex">
                <SavingIndicator />
              </span>
            )}
          </div>
        ) : null}
        {primary ? <div className="flex flex-col [&>*]:w-full">{primary}</div> : null}
        {stackExtra && extra ? <div className="flex flex-col [&>*]:w-full">{extra}</div> : null}
        {stackExtra && back ? <div className="flex flex-col [&>*]:w-full">{back}</div> : null}
        {!stackExtra && (back || extra) ? (
          <div className="flex items-center gap-2 [&>*]:min-w-0 [&>*]:flex-1">
            {back}
            {extra}
          </div>
        ) : null}
      </div>

      <div className="hidden flex-wrap items-center justify-between gap-3 sm:flex">
        <div className="flex min-w-0 items-center gap-3">
          {back}
          {leading}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-3 sm:gap-4">
          {/* What the step says first, then the save state: a tick beside "1 field left"
              read as that field's tick (owner, 2026-11-30). */}
          {status}
          {showSaveState ? <SavingIndicator /> : null}
          {extra}
          {primary}
        </div>
      </div>
    </footer>
  );
}
