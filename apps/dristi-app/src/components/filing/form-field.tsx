"use client";

import * as React from "react";
import { CheckIcon, InfoIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel, FieldTitle } from "@/components/ui/field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  FieldLock,
  FieldReadOnly,
  useCorrection,
  useCorrectionInstance,
} from "@/components/filing/posture";
import { useFieldPolicy } from "@/components/filing/field-policy";
import { defectState } from "@/lib/tasks/defects";
import { inferEmpty, useMissingField } from "@/components/filing/missing-fields";
import { useTranslations } from "next-intl";

/** The `*` / "optional" marker after a label. */
export function RequiredMark({ optional }: { optional?: boolean }) {
  const t = useTranslations();
  if (optional) {
    return <span className="font-normal text-muted-foreground">{t("formField_optional")}</span>;
  }
  return (
    <>
      <span aria-hidden className="text-destructive">
        *
      </span>
      <span className="sr-only">{t("formField_required")}</span>
    </>
  );
}

/**
 * Small "i" tooltip beside a label. Keyboard-reachable; the visible label carries meaning.
 * The target is the DS 40px icon button — pulled back with `-my-2` so a label row that
 * carries a tip is still the height of one that doesn't.
 */
export function LabelTip({ children }: { children: React.ReactNode }) {
  const t = useTranslations();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("formField_moreAboutThisField")}
          className="-my-3 -mr-2.5 -ml-2 align-middle text-muted-foreground"
        >
          <InfoIcon aria-hidden />
        </Button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">{children}</TooltipContent>
    </Tooltip>
  );
}

/**
 * Label + control + help text, wired through the DS `Field` so descriptions and errors
 * bind via aria-describedby. `required` adds the asterisk; `optional` adds the muted
 * "optional". Use `asGroup` when the control isn't a single labelled input (segmented,
 * address block).
 *
 * Passing `error` renders `FieldError` and marks the field invalid, which the DS `Input`
 * and `Textarea` read for `aria-invalid`. Other controls need `aria-invalid` themselves —
 * the DS only wires the two that call `useFieldControlProps`.
 */
export function FormField({
  label,
  name,
  required,
  optional,
  tip,
  help,
  helpPlacement = "below",
  error: ownError,
  empty: emptyProp,
  missingError,
  asGroup = false,
  className,
  children,
}: {
  label: React.ReactNode;
  /**
   * The key this field writes on its record ("ifsc", "age"). Only needed so a scrutiny
   * defect can point at it — see `posture.tsx`; it changes nothing in the ordinary flow.
   */
  name?: string;
  required?: boolean;
  optional?: boolean;
  tip?: React.ReactNode;
  help?: React.ReactNode;
  /** Guidance normally follows the control; "above" puts it between label and control. */
  helpPlacement?: "above" | "below";
  /** What is wrong with the current value. Shown under the control, read out with it. */
  error?: React.ReactNode;
  /**
   * Whether a required field is still empty, for the footer's count of what is left
   * (`missing-fields.tsx`). Read from the one control's `value` when not passed; pass it
   * where the field holds a group or its value is not the answer.
   */
  empty?: boolean;
  /**
   * What the field says once the guide marks it, where "Required" would be wrong: the box
   * holds text that is not an answer yet (a search not followed by a choice).
   */
  missingError?: React.ReactNode;
  asGroup?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const t = useTranslations();
  const correction = useCorrection();
  const instance = useCorrectionInstance();
  // A host's check on this field (bulk filing), when the section has nothing of its own to say.
  const policy = useFieldPolicy();
  const { missing, flagged, settled } = useMissingField(
    required && !optional ? (emptyProp ?? inferEmpty(children)) : null,
  );
  const hostIssue = policy && name ? policy.issueAt(instance, name) : null;
  // Put right earlier in this visit: it stays where the filer fixed it, saying so.
  const hostFixed = !hostIssue && !!policy && !!name && !!policy.fixedAt?.(instance, name);
  const error =
    ownError ?? hostIssue ?? (flagged ? (missingError ?? t("formField_requiredError")) : undefined);
  const defect = correction && name ? correction.defectAt(correction.step, instance, name) : null;
  const autoUnlocked =
    correction && name && !defect
      ? correction.isAutoUnlocked?.(correction.step, instance, name)
      : false;
  const locked = !!correction && !defect && !autoUnlocked && !correction.unlockAll;

  const marker = required || optional ? <RequiredMark optional={optional} /> : null;

  const resolved = defect ? defectState(defect, correction?.valueOf(defect)) === "resolved" : false;
  const active = !!defect && correction?.activeDefect === defect.n;
  const hintId = defect ? `flagged-${defect.n}` : undefined;

  /*
   * A word after the field's name, not a chip on the far side of the row (v3.2).
   *
   * The form is the record now; the work happens in the panel. So this says only which
   * state the field is in, quietly, and keeps the left rule from being colour alone
   * (`foundations/laws`). The sentence beside it is `sr-only` because a screen-reader
   * user gets no rule and no panel adjacency — "read only" on its own would tell them the
   * control is shut and nothing about where to act (`ACCESSIBILITY.md` §4/§5).
   */
  const tag = defect ? (
    <span
      id={hintId}
      className={cn(
        "shrink-0 self-center text-caption font-normal",
        resolved ? "text-success-ink" : "text-muted-foreground",
      )}
    >
      · {resolved ? t("formField_corrected") : t("formField_flagged")}
      <span className="sr-only">
        {resolved
          ? t("formField_byScrutinyAndCorrectedInThe")
          : t("formField_byScrutinyCorrectItInThe")}
      </span>
    </span>
  ) : null;

  const labelBody = (
    <>
      {/* One inline run, so on a label that wraps the mark and the tip follow its last
          word instead of standing at the far end of the row, a line away from it. */}
      <span>
        {label}
        {marker ? <> {marker}</> : null}
        {tip ? (
          <>
            {" "}
            <LabelTip>{tip}</LabelTip>
          </>
        ) : null}
      </span>
      {tag}
    </>
  );

  const field = (
    <Field
      className={cn(
        asGroup ? "gap-3" : "gap-2",
        /* Asked for by the count: the red arrives softly and its halo fades after a beat,
           leaving the border and "Required" (owner, 2026-12-03). */
        flagged &&
          "[&_[aria-invalid=true]]:transition-[border-color,box-shadow] [&_[aria-invalid=true]]:duration-500 motion-reduce:[&_[aria-invalid=true]]:transition-none",
        flagged && settled && "[&_[aria-invalid=true]]:ring-transparent",
        className,
      )}
      data-invalid={error ? true : undefined}
      data-missing-field={missing || undefined}
      data-flagged={hostIssue || hostFixed ? true : undefined}
    >
      {asGroup ? (
        <FieldTitle className="text-body-compact">{labelBody}</FieldTitle>
      ) : (
        <FieldLabel className="text-body-compact">{labelBody}</FieldLabel>
      )}
      {help && helpPlacement === "above" ? <FieldDescription>{help}</FieldDescription> : null}
      {children}
      {help && helpPlacement === "below" ? <FieldDescription>{help}</FieldDescription> : null}
      {error ? (
        <FieldError
          className={
            flagged
              ? "animate-in duration-200 fade-in-0 slide-in-from-top-1 motion-reduce:animate-none"
              : undefined
          }
        >
          {error}
        </FieldError>
      ) : null}
      {hostFixed && !error ? (
        <p className="flex items-center gap-1.5 text-body-compact text-success-ink">
          <CheckIcon aria-hidden className="size-4 shrink-0" />
          Fixed
        </p>
      ) : null}
    </Field>
  );

  // A host showing only what it flagged (bulk's case flow): the rest steps out.
  if (!correction && policy?.focus && !hostIssue && !hostFixed) return null;
  if (!correction) return field;

  if (defect) {
    /*
     * Flagged: a rule down the left, and nothing else. The rule is neutral until the panel
     * is on this defect, brand while it is, and success once it is corrected — so the one
     * link between the two panes is which field is lit. No inset, no frame: the correction
     * is made in the panel's card (v3.2).
     */
    return (
      <div
        id={`defect-${defect.n}`}
        data-defect-group
        data-defect={defect.n}
        className={cn(
          "scroll-mt-6 border-l-2 pl-3 transition-colors",
          resolved ? "border-l-success-ink" : active ? "border-l-primary" : "border-l-border",
        )}
      >
        <FieldReadOnly readOnly hintId={hintId}>
          {field}
        </FieldReadOnly>
      </div>
    );
  }

  // Auto-unlocked: part of the correction scope but no defect card — the advocate can
  // change these if the upstream date they depend on has changed (spec 0024 §3.3).
  if (autoUnlocked) {
    return <div data-auto-unlocked>{field}</div>;
  }

  /*
   * Untouched by scrutiny: not this round's business, so by default it is not on screen at
   * all — eight flagged fields scattered through the whole form is a needle-in-haystack
   * read. The header's toggle brings the rest back for context, receded to one opacity
   * step; the DS `disabled` treatment is neutralised by the correction screen's centre
   * pane so the two never compound (owner, 2026-08-21).
   */
  if (!correction.showAll) return null;
  return (
    <FieldLock locked={locked}>
      {/* Receded by the correction screen's record pane, for every section alike. */}
      <div>{field}</div>
    </FieldLock>
  );
}
