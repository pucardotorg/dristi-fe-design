"use client";

/**
 * What holds signing back, asked for only when the filer tries to go on: Preview's
 * "Continue to sign" and the locked Sign and Pay fees rows in the steps menu open this one
 * dialog, which lists the unfinished sections and starts the walk through them (owner,
 * 2026-12-03). Preview itself carries no list: its cards already mark what is empty.
 */

import * as React from "react";
import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { useProfile } from "@/lib/filing/profile";
import { getStep } from "@/lib/filing/steps";
import { useFiling } from "@/lib/filing/store";
import { whatsLeft } from "@/lib/filing/whats-left";
import { Button } from "@/components/ui/button";
import {
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Dialog,
} from "@/components/ui/dialog";
import { ChromeDialogContent } from "@/components/chrome/app-chrome";
import { useCourtText } from "@/components/court/court-provider";
import { withMissing } from "@/components/filing/missing-fields";
import {
  SectionsToFinishList,
  UnplacedDetails,
  useFinishTitle,
  type SectionToFinish,
} from "@/components/filing/sections-to-finish";

/** The unfinished sections, in the filing's order, each opening with its gaps marked. Stable
 * between renders while the draft is unchanged. */
export function useSignGateSections(): SectionToFinish[] {
  const t = useTranslations();
  const courtText = useCourtText();
  const { draft, hrefFor } = useFiling();
  const { profile } = useProfile();
  return React.useMemo(
    () =>
      whatsLeft(draft, profile).map(({ step, items }) => {
        const details: string[] = [];
        // Only the reason that isn't an empty field gets a line: the filer not on the case.
        // A section's missing fields or files are listed nowhere here, alike (owner, 2026-12-03).
        for (const item of items) {
          if (item.kind === "filer") {
            details.push(
              t("whatsLeft_youAreNotLinked"),
              item.step === "advocate"
                ? t("whatsLeft_addYourselfAsAdvocate")
                : t("whatsLeft_addYourselfAsComplainant"),
            );
          }
        }
        const plain = step === "documents" || items.some((x) => x.kind === "filer");
        return {
          key: step,
          title: courtText(getStep(step).title),
          href: plain ? hrefFor(step) : withMissing(hrefFor(step)),
          details: details.length ? details : undefined,
        };
      }),
    [draft, profile, t, courtText, hrefFor],
  );
}

const NONE: string[] = [];

export function SignGateDialog({
  open,
  onOpenChange,
  sections: given,
  unplaced: givenUnplaced = NONE,
  onNavigate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sections: SectionToFinish[];
  /** The court's messages no section claims (after a refused check). */
  unplaced?: string[];
  /** Called before following a section; return true to stop it (a leave guard). */
  onNavigate?: (href: string) => boolean | void;
}) {
  const t = useTranslations();
  const finishTitle = useFinishTitle();
  /* Keep what was shown while the dialog fades out: a host that clears the list on close
     would otherwise flash "Finish 0 sections" on the way out. */
  // Compared by content, so a host that rebuilds the same list each render never loops.
  const key = JSON.stringify([given, givenUnplaced]);
  const [kept, setKept] = React.useState({ key, sections: given, unplaced: givenUnplaced });
  if (open && kept.key !== key) setKept({ key, sections: given, unplaced: givenUnplaced });
  const { sections, unplaced } = open ? { sections: given, unplaced: givenUnplaced } : kept;
  const first = sections[0];
  const startRef = React.useRef<HTMLAnchorElement>(null);
  const follow = (href: string) => {
    if (onNavigate?.(href) === true) return true;
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ChromeDialogContent
        pinned
        mobileSheet
        className="sm:max-w-md"
        // Focus lands on the way on, the dialog's primary act, not on Close.
        onOpenAutoFocus={(event) => {
          if (!startRef.current) return;
          event.preventDefault();
          startRef.current.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{finishTitle(sections.length)}</DialogTitle>
        </DialogHeader>

        {/* Scrolls on its own when the list is long, so the header and footer stay put. */}
        {/* The list starts close under the title (about 20px to the first name), and its
            rows bleed upward by their own inset; the header's own gap is enough. */}
        <DialogBody className="flex flex-col gap-3 group-data-pinned/dialog-content:pt-0 group-data-pinned/dialog-content:pb-2">
          <SectionsToFinishList sections={sections} onNavigate={follow} />
          <UnplacedDetails lines={unplaced} />
        </DialogBody>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("common_close")}
          </Button>
          {first ? (
            <Button asChild>
              <Link
                ref={startRef}
                href={first.href}
                onClick={(event) => {
                  if (follow(first.href) === true) event.preventDefault();
                }}
              >
                {t("signGate_startWith", { section: first.title })}
                <ArrowRightIcon data-icon="inline-end" aria-hidden />
              </Link>
            </Button>
          ) : null}
        </DialogFooter>
      </ChromeDialogContent>
    </Dialog>
  );
}
