"use client";

/**
 * "View uploaded documents": every document on the filing, in the rail beside the form.
 *
 * It replaces a modal drawer that covered the form it was meant to help fill, listed only
 * what was uploaded at intake, and ended in two buttons that went to the same page (owner,
 * 2026-12-02). It is the source panel's column, not a new surface: from `xl` it docks
 * beside the form, so a document can be read while typing, and the source or signing rail
 * steps aside while it is open; below `xl` it is a sheet, as the source panel is.
 *
 * The list is the List of documents' own groups, so a document has one name everywhere
 * ("Cheque 2", not a second "Cheque (front side)"). Each thumbnail is the shared one, with
 * its hover and focus preview; opening a document shows it in the rail itself, with the
 * way back to the list.
 */

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { FileUpIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { useRoomForLabelledNav, useSourceDock } from "@/hooks/use-min-width";
import { useFiling } from "@/lib/filing/store";
import type { CaseDocument, DocumentGroup } from "@/lib/filing/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TOP_BAR_HEIGHT } from "@/components/filing/chrome";
import { useDocumentsRail, useSourceRailSlot } from "@/components/filing/filing-shell";
import { useInCorrection } from "@/components/filing/posture";
import { SourcePanelBody } from "@/components/filing/source-panel";
import { SlotThumbnail, ThumbnailWell } from "@/components/filing/upload/thumbnail";
import { useChrome } from "@/components/shell/chrome";
import { useRailWidth } from "@/components/filing/rail-width";

/** The List of documents' groups, keeping only documents with a file on them. */
function uploadedGroups(groups: DocumentGroup[]): DocumentGroup[] {
  return groups
    .map((g) => ({ ...g, docs: g.docs.filter((d) => !!d.file) }))
    .filter((g) => g.docs.length > 0);
}

/** "Complainant 1: documents" reads as "Complainant 1" under the rail's own title. */
function groupLabel(title: string): string {
  return title.replace(/\s*(:|—)\s*documents$/, "");
}

/** How many documents on the filing have a file: the count beside "View uploaded documents". */
export function UploadedCountBadge() {
  const t = useTranslations();
  const { draft } = useFiling();
  const n = uploadedGroups(draft.documents).reduce((sum, g) => sum + g.docs.length, 0);
  return (
    <Badge variant="secondary" className="tabular-nums">
      {n}
      <span className="sr-only">{t("documentsPanel_uploaded")}</span>
    </Badge>
  );
}

export function DocumentsPanel() {
  const t = useTranslations();
  const { open, setOpen } = useDocumentsRail();
  const wide = useSourceDock();
  const inCorrection = useInCorrection();
  const docked = wide && !inCorrection;
  const slot = useSourceRailSlot();
  const roomy = useRoomForLabelledNav();
  const { foldNav } = useChrome();
  const rail = useRailWidth();

  // Below `2xl` a third column leaves the form too narrow: the nav folds, as for the
  // source panel, once per opening.
  const crowded = open && docked && !roomy;
  const wasCrowded = React.useRef(false);
  React.useEffect(() => {
    if (crowded && !wasCrowded.current) foldNav();
    wasCrowded.current = crowded;
  }, [crowded, foldNav]);

  if (!open) return null;

  if (docked && slot) {
    return createPortal(
      <aside
        aria-label={t("documentsPanel_title")}
        style={{
          top: TOP_BAR_HEIGHT,
          height: `calc(100svh - ${TOP_BAR_HEIGHT})`,
          ...(rail.width ? { width: rail.width } : {}),
        }}
        className="sticky flex w-(--source-panel-w) shrink-0 flex-col self-start overflow-y-auto border-l border-hairline bg-card"
      >
        {rail.handle}
        <DocumentsPanelBody onClose={() => setOpen(false)} />
      </aside>,
      slot,
    );
  }

  return (
    <Sheet open onOpenChange={setOpen}>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto data-[side=right]:w-full sm:max-w-md [&>[data-slot=sheet-close]]:z-20"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>{t("documentsPanel_title")}</SheetTitle>
          <SheetDescription>{t("documentsPanel_description")}</SheetDescription>
        </SheetHeader>
        {/* The sheet brings its own close button. */}
        <DocumentsPanelBody />
      </SheetContent>
    </Sheet>
  );
}

function DocumentsPanelBody({ onClose }: { onClose?: () => void }) {
  const t = useTranslations();
  const { draft, hrefFor } = useFiling();
  const groups = uploadedGroups(draft.documents);
  const count = groups.reduce((sum, g) => sum + g.docs.length, 0);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const opened: CaseDocument | undefined = groups
    .flatMap((g) => g.docs)
    .find((d) => d.id === openId);

  const close = onClose ? (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="-mr-2 shrink-0"
      onClick={onClose}
      aria-label={t("documentsPanel_close")}
    >
      <XIcon aria-hidden />
    </Button>
  ) : null;

  // One document, read in the rail: the source panel's own body, with the way back.
  if (opened?.file) {
    return (
      <SourcePanelBody
        open
        onOpenChange={() => undefined}
        title={opened.name}
        eyebrow={t("documentsPanel_title")}
        file={opened.file}
        imageAlt={opened.name}
        uploadHref={hrefFor("documents")}
        onBack={() => setOpenId(null)}
        backLabel={t("documentsPanel_backToAllDocuments")}
        trailing={close}
      />
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <div className="sticky top-0 z-10 flex items-start gap-3 border-b border-hairline bg-card px-6 py-4">
        <div className="min-w-0 flex-1">
          <p className="text-body font-semibold text-foreground">{t("documentsPanel_title")}</p>
          <p className="text-caption text-muted-foreground tabular-nums">
            {count === 1
              ? t("documentsPanel_oneDocument")
              : t("documentsPanel_countDocuments", { count: String(count) })}
          </p>
        </div>
        {close}
      </div>

      {groups.length === 0 ? (
        <Empty className="flex-1 px-6 py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon" className="mb-3 size-12 [&_svg]:size-6">
              <FileUpIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle className="text-body font-semibold">
              {t("documentsPanel_nothingUploadedYet")}
            </EmptyTitle>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild variant="outline">
              <Link href={hrefFor("documents")}>{t("documentsPanel_openListOfDocuments")}</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="flex flex-1 flex-col gap-6 px-6 py-5">
          {groups.map((g) => (
            <section key={g.id} aria-label={groupLabel(g.title)} className="flex flex-col gap-1">
              <h3 className="text-caption font-semibold text-muted-foreground">
                {groupLabel(g.title)}
              </h3>
              <ul className="flex flex-col">
                {g.docs.map((d) => (
                  <li
                    key={d.id}
                    className="flex items-center gap-3 border-b border-hairline py-2.5 last:border-b-0"
                  >
                    <ThumbnailWell className="sm:h-12 sm:w-16">
                      <SlotThumbnail
                        file={d.file ?? undefined}
                        label={d.name}
                        onPreview={() => setOpenId(d.id)}
                      />
                    </ThumbnailWell>
                    <span className="min-w-0 flex-1 text-body-compact text-foreground">
                      {d.name}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {groups.length > 0 ? (
        <div className="sticky bottom-0 border-t border-hairline bg-card px-6 py-4">
          <Button asChild variant="outline" className="w-full">
            <Link href={hrefFor("documents")}>{t("documentsPanel_openListOfDocuments")}</Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
