"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronRightIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { getStep, type StepId } from "@/lib/filing/steps";
import { stepForValidationField, type ValidationError } from "@/lib/filing/validation";
import { Button } from "@/components/ui/button";

type MissingDetailsListProps = {
  problems: ValidationError[];
  /** Saved participant ids → the step each is entered on (`participantSteps`). */
  participantSteps: Map<string, StepId>;
  /** Take the filer to the section that holds the item. */
  onGo: (step: StepId) => void;
};

/**
 * What the court's completeness check still needs, each with a way straight to the
 * section that holds it. Shared by Preview ("Continue to sign" refused) and Sign (opened
 * before the filing was complete). The button wraps under its item where the column is
 * narrow, as in Sign's rail.
 */
export function MissingDetailsList({ problems, participantSteps, onGo }: MissingDetailsListProps) {
  const t = useTranslations();
  return (
    <ul className="flex flex-col divide-y divide-hairline">
      {problems.map((p, i) => {
        const step = stepForValidationField(p.field, p.message, participantSteps);
        return (
          <li
            key={`${p.field}-${i}`}
            className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 py-3"
          >
            <span className="flex min-w-0 flex-1 basis-48 items-start gap-2 text-body-compact">
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning-ink" aria-hidden />
              {p.message}
            </span>
            {step ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={() => onGo(step)}
              >
                {t("previewSection_goToTitle", { title: getStep(step).title })}
              </Button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

type IncompleteSectionsListProps = {
  sections: { key: string; title: string; href: string }[];
  /** Runs before the link is followed; call `event.preventDefault()` to stay. */
  onFollow?: (event: React.MouseEvent<HTMLAnchorElement>, href: string) => void;
};

/**
 * The sections still to complete, each a way straight into it. Shared by Preview's
 * "sections incomplete" and Sign opened on a draft that is not finished.
 */
export function IncompleteSectionsList({ sections, onFollow }: IncompleteSectionsListProps) {
  return (
    <ul className="flex flex-col">
      {sections.map((s) => (
        <li key={s.key}>
          <Button
            asChild
            variant="ghost"
            className="h-10 w-full justify-start gap-2 px-2 font-normal"
          >
            <Link href={s.href} onClick={onFollow ? (event) => onFollow(event, s.href) : undefined}>
              <span className="min-w-0 flex-1 truncate text-left">{s.title}</span>
              <ChevronRightIcon aria-hidden className="text-muted-foreground" />
            </Link>
          </Button>
        </li>
      ))}
    </ul>
  );
}
