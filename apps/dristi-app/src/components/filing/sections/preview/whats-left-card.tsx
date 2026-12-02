"use client";

/**
 * "What's left": everything that holds signing back, at the top of Preview, by section
 * in the filing's order, each a link straight to where it is fixed. Preview itself is
 * never blocked by it (owner, 2026-12-03).
 */

import * as React from "react";
import Link from "next/link";
import { ChevronRightIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { FormCard } from "@/components/filing/form-card";

/** One section's row: its name, and what is left in it. */
export type LeftRow = {
  key: string;
  section: string;
  href: string;
  lines: { what: string; how?: string }[];
};

export const WHATS_LEFT_ID = "whats-left";

export function WhatsLeftCard({
  rows,
  onNavigate,
}: {
  rows: LeftRow[];
  /** Called before following a row; return true to stop it (a leave guard). */
  onNavigate?: (href: string) => boolean | void;
}) {
  const t = useTranslations();
  return (
    <section
      id={WHATS_LEFT_ID}
      tabIndex={-1}
      aria-labelledby={`${WHATS_LEFT_ID}-title`}
      className="scroll-mt-6 outline-none"
    >
      <FormCard
        title={
          <span id={`${WHATS_LEFT_ID}-title`} className="flex items-center gap-2">
            <TriangleAlertIcon className="size-4 shrink-0 text-warning-ink" aria-hidden />
            {t("whatsLeft_title")}
          </span>
        }
        contentClassName="gap-0"
      >
        <ul className="-mx-2 flex flex-col divide-y divide-hairline">
          {rows.map((row) => (
            <li key={row.key}>
              <Link
                href={row.href}
                onClick={(event) => {
                  if (onNavigate?.(row.href) === true) event.preventDefault();
                }}
                className="flex min-h-14 items-start gap-4 rounded-lg px-2 py-3 text-body-compact outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-focus-ring max-sm:flex-wrap max-sm:gap-x-2 max-sm:gap-y-1"
              >
                <span className="w-40 shrink-0 font-medium text-foreground max-sm:w-auto max-sm:basis-full">
                  {row.section}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  {row.lines.map((line, i) => (
                    <span key={i} className="flex flex-col">
                      <span className="text-foreground">{line.what}</span>
                      {line.how ? <span className="text-muted-foreground">{line.how}</span> : null}
                    </span>
                  ))}
                </span>
                <ChevronRightIcon
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  aria-hidden
                />
              </Link>
            </li>
          ))}
        </ul>
      </FormCard>
    </section>
  );
}

/** Take the filer to the list: scrolled to, and focused so it is read out. */
export function goToWhatsLeft() {
  const card = document.getElementById(WHATS_LEFT_ID);
  if (!card) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  card.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
  card.focus({ preventScroll: true });
}
