"use client";

import type { CaseRecord } from "@/lib/cases/types";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDownIcon, DownloadIcon, Share2Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ShareDialog } from "@/components/access/share-dialog";
import type { AccessPerson } from "@/lib/access/content";
import { useCaseBail } from "@/components/cases/case-bail-flow";
import { useCaseReader } from "@/components/cases/case-reader";
import { Identifier } from "@/components/chrome/identifier";
import { SubmitDocumentsDialog } from "@/components/cases/submit-documents-form";
import { useCourt } from "@/components/court/court-provider";
import { useCourtSession } from "@/components/employee/use-court-role";
import { courtRoleLabel } from "@/lib/employee/content";
import { rebaseCaseHref } from "@/lib/cases/case-reader";
import { caseSectionHref } from "@/lib/cases/sections";
import { DownloadCaseFileDialog } from "@/components/cases/download-case-file-dialog";
import type { AccessCase } from "@/lib/access/content";
import { useTranslations } from "next-intl";

/**
 * Share access was hidden for v1 on Sept 17 and is back on Sept 18: the lead
 * designer's rule is that design carries the full feature list and the
 * developers cut what is out of a version's scope. The flag stays so that cut
 * is one line.
 */
const SHARE_ACCESS_ENABLED = true;

/**
 * Case-file header actions. Beyond Neer's own filings, this is the case-access hub:
 * Share access (this one case) and the entries into Mohit's bond flow (generate bond,
 * status). The bail application itself opens from Raise application, under Bail. The bail lifecycle + dialogs live in <CaseBailProvider>, which
 * wraps the page, so the in-page bond-task card and these entries share one state.
 */
/**
 * On a tablet held upright the actions row is wide, and Make filings beside two
 * 40px icons stretched into a slab (owner, Sept 21). There the two icon actions
 * take their words and the three share the row. A phone keeps the icons (no
 * room); the desk layout keeps them too (the row is packed at the far end).
 */
const WORDED_ON_TABLET =
  "sm:w-auto sm:flex-1 sm:gap-2 sm:px-4 " +
  "md:pointer-fine:w-10 md:pointer-fine:flex-none md:pointer-fine:px-0 " +
  "md:landscape:w-10 md:landscape:flex-none md:landscape:px-0";
/** The primary's place in the row — Make filings' own, so Generate order lands there too. */
const GENERATE_ORDER =
  "order-first flex-1 md:pointer-fine:order-none md:pointer-fine:flex-none md:landscape:order-none md:landscape:flex-none";
const TABLET_WORD = "hidden sm:inline md:pointer-fine:hidden md:landscape:hidden";

export function CaseHeaderActions({
  record,
  accessCase,
  disposed = false,
  shareReadOnly = false,
  shareExtraPeople,
  orderHref,
}: {
  /** The case, for what Download case file offers (its case file, CFL-10). */
  record: CaseRecord;
  accessCase: AccessCase;
  /** A disposed case still takes applications and documents (certified
   *  copies, restoration, return of documents), but no fresh bail filings.
   *  Working guess, open question Q-5. */
  disposed?: boolean;
  /** The viewer holds only office access here — share becomes view-only. */
  shareReadOnly?: boolean;
  /** The case's own nama advocates and staff, derived server-side. */
  shareExtraPeople?: AccessPerson[];
  /** The court's order screen for this case. Read only by the court, and absent where
   *  the court has no order screen to open for it yet. */
  orderHref?: string;
}) {
  const t = useTranslations();
  const bail = useCaseBail();
  const [shareOpen, setShareOpen] = React.useState(false);
  const [downloadOpen, setDownloadOpen] = React.useState(false);
  const [submitOpen, setSubmitOpen] = React.useState(false);
  /* Held here so an item that opens a dialog also closes the menu: the
     items keep the menu from closing itself (so focus is not thrown back to
     the trigger under the dialog), and it was left open behind it. */
  const [filingsOpen, setFilingsOpen] = React.useState(false);
  const router = useRouter();
  const caseId = accessCase.id;
  /* The court reads this same header with two changes (owner, 2026-10-13): no Share
     access — case access is the parties' to give — and Generate order where the
     advocate's Make filings stands. Download stays for both. */
  const court = useCaseReader() === "court";
  const courtSession = useCourtSession();
  const { court: courtId } = useCourt();

  return (
    <TooltipProvider>
      {/* On a phone or a tablet held upright the row spans the header: the primary leads and takes the
          width, the two icon actions close the line. Left-packed at three
          different widths they read as loose parts (owner, Sept 21). */}
      <div className="flex w-full shrink-0 items-center gap-2 md:pointer-fine:w-auto md:landscape:w-auto">
        {SHARE_ACCESS_ENABLED && !court ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className={WORDED_ON_TABLET}
                aria-label={t("caseHeaderActions_shareAccessToThisCase")}
                onClick={() => setShareOpen(true)}
              >
                <Share2Icon aria-hidden />
                <span className={TABLET_WORD}>{t("caseHeaderActions_shareAccess")}</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              {t("caseHeaderActions_shareAccessToThisCase")}
            </TooltipContent>
          </Tooltip>
        ) : null}

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className={WORDED_ON_TABLET}
              aria-label={t("caseHeaderActions_downloadCaseFile")}
              onClick={() => setDownloadOpen(true)}
            >
              <DownloadIcon aria-hidden />
              <span className={TABLET_WORD}>{t("caseHeaderActions_download")}</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">{t("caseHeaderActions_downloadCaseFile")}</TooltipContent>
        </Tooltip>

        {court ? (
          /* The court submits documents too, and signs its own (DSB-04,
             DSB-18; PM, Oct 26): beside the order, never its primary. */
          <Button
            type="button"
            variant="outline"
            className="flex-1 md:pointer-fine:flex-none md:landscape:flex-none"
            onClick={() => setSubmitOpen(true)}
          >
            {t("caseHeaderActions_submitDocuments")}
          </Button>
        ) : null}

        {court ? (
          orderHref ? (
            <Button asChild className={GENERATE_ORDER}>
              <Link href={orderHref}>{t("caseHeaderActions_generateOrder")}</Link>
            </Button>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  aria-disabled
                  className={`${GENERATE_ORDER} aria-disabled:opacity-50 aria-disabled:hover:bg-primary aria-disabled:active:translate-y-0`}
                >
                  {t("caseHeaderActions_generateOrder")}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" align="end">
                {t("caseHeaderActions_theOrderScreenIsNotConnected")}
              </TooltipContent>
            </Tooltip>
          )
        ) : (
          <DropdownMenu open={filingsOpen} onOpenChange={setFilingsOpen}>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                className="order-first flex-1 md:pointer-fine:order-none md:pointer-fine:flex-none md:landscape:order-none md:landscape:flex-none"
              >
                {t("caseHeaderActions_makeFilings")}
                <ChevronDownIcon data-icon="inline-end" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-max min-w-(--radix-dropdown-menu-trigger-width) whitespace-nowrap"
            >
              <DropdownMenuItem asChild>
                <Link href={`/cases/${caseId}/filings/application`}>
                  {t("caseHeaderActions_raiseApplication")}
                </Link>
              </DropdownMenuItem>
              {/* A dialog over the case, as every filing is; not a page. */}
              <DropdownMenuItem
                onSelect={(event) => {
                  event.preventDefault();
                  setFilingsOpen(false);
                  setSubmitOpen(true);
                }}
              >
                {t("caseHeaderActions_submitDocuments")}
              </DropdownMenuItem>
              {/* Bail is raised from Raise application, under its own type. */}
              {disposed ? null : (
                <DropdownMenuItem
                  onSelect={(event) => {
                    event.preventDefault();
                    setFilingsOpen(false);
                    bail.openBondDirect();
                  }}
                >
                  {t("caseHeaderActions_generateBailBond")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <SubmitDocumentsDialog
        open={submitOpen}
        onOpenChange={setSubmitOpen}
        caseId={caseId}
        court={
          court
            ? {
                name: courtSession.name,
                role: courtRoleLabel(courtSession.role, courtId),
                court: courtSession.court,
              }
            : undefined
        }
        caseLine={
          <>
            <Identifier value={accessCase.caseNumber} label={t("caseHeaderActions_caseNumber")} />
            <span aria-hidden> · </span>
            {accessCase.title}
          </>
        }
        // Lands on the register the submission is designed to appear in.
        onSubmitted={() =>
          router.push(
            rebaseCaseHref(caseSectionHref(caseId, "documents"), court ? "court" : "advocate"),
          )
        }
      />

      <DownloadCaseFileDialog
        open={downloadOpen}
        onOpenChange={setDownloadOpen}
        record={record}
        caseNumber={accessCase.caseNumber}
        title={accessCase.title}
        court={accessCase.court}
      />

      {SHARE_ACCESS_ENABLED && !court ? (
        <ShareDialog
          open={shareOpen}
          onOpenChange={setShareOpen}
          cases={[accessCase]}
          locale="en"
          readOnly={shareReadOnly}
          extraPeople={shareExtraPeople}
        />
      ) : null}
    </TooltipProvider>
  );
}
