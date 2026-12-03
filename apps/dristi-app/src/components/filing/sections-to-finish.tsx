"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";

/** One unfinished section: where it opens, and what the court's check said about it. */
export type SectionToFinish = {
  key: string;
  title: string;
  href: string;
  /** The backend's own words about this section, shown quietly under its name. */
  details?: string[];
};

/** "Finish N sections to sign", the one title every list of what is left uses. */
export function useFinishTitle(): (count: number) => string {
  const t = useTranslations();
  return (count) =>
    count === 1
      ? t("sectionsToFinish_finishOneSectionToSign")
      : t("sectionsToFinish_finishCountSectionsToSign", { count: String(count) });
}

/**
 * What is left before signing, one row per section, each opening that section with its
 * empty fields marked. The same rows wherever the question comes up: the locked Sign and
 * Pay fees rows in the steps menu, and Preview when Continue to sign is refused (owner,
 * 2026-12-01), so the product says it one way everywhere.
 */
export function SectionsToFinishList({
  sections,
  onNavigate,
}: {
  sections: SectionToFinish[];
  /** Called before following a row; return true to stop it (a leave guard). */
  onNavigate?: (href: string) => boolean | void;
}) {
  return (
    /* Bled by the rows' own inset, so their text lines up with the dialog title and the
       chevrons with its close button; the dialog body scrolls, not the list. */
    <ul className="-mx-2 -mt-2 flex flex-col divide-y divide-hairline">
      {sections.map((s) => (
        <li key={s.key}>
          <Button
            asChild
            variant="ghost"
            className="h-auto min-h-12 w-full justify-start gap-3 rounded-lg px-2 py-3 font-normal"
          >
            <Link
              href={s.href}
              onClick={(event) => {
                if (onNavigate?.(s.href) === true) event.preventDefault();
              }}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
                <span className="truncate font-medium">{s.title}</span>
                {s.details?.map((d, i) => (
                  <span
                    key={i}
                    className="text-body-compact whitespace-normal text-muted-foreground"
                  >
                    {d}
                  </span>
                ))}
              </span>
              <ChevronRightIcon aria-hidden className="shrink-0 text-muted-foreground" />
            </Link>
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** Backend messages no section claims: plain lines under the list, never dropped. */
export function UnplacedDetails({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1 px-2 text-body-compact text-muted-foreground">
      {lines.map((l, i) => (
        <li key={i}>{l}</li>
      ))}
    </ul>
  );
}
