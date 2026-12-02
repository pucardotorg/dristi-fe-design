"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  FileTextIcon,
  FileUpIcon,
  PanelRightCloseIcon,
  PanelRightOpenIcon,
  UploadIcon,
} from "lucide-react";

import { formatBytes, useFilePages } from "@/lib/filing/files";
import type { StoredFileRef } from "@/lib/filing/types";
import { useRoomForLabelledNav, useSourceDock } from "@/hooks/use-min-width";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { TOP_BAR_HEIGHT } from "@/components/filing/chrome";
import { useChrome } from "@/components/shell/chrome";
import {
  useDocumentsRail,
  useSourceCollapse,
  useSourceRailSlot,
} from "@/components/filing/filing-shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLocalStorageValue, writeLocalStorageValue } from "@/hooks/use-local-storage-value";
import { useInCorrection } from "@/components/filing/posture";
import { ZoomablePreview } from "@/components/filing/zoomable-preview";
import { useRailWidth } from "@/components/filing/rail-width";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTranslations } from "next-intl";

/**
 * A document to show in the panel. `id` names its upload slot: the label is the file's
 * name, and one file uploaded into two slots would give two chips the same label.
 */
export type SourceChip = { id: string; label: string; active: boolean; onClick: () => void };

export type SourcePanelProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * What the panel is showing: the document itself ("Identity proof", "Cheque"). This
   * is the rail's resting subject — it holds whether or not a field has been asked about.
   */
  title: string;
  /**
   * The one field being explained ("Full name"), set *only* when the person asked about
   * it from the form. Absent means nobody asked: the rail is then the document and says
   * so, rather than naming whichever field happened to be read first (owner, 2026-09-23).
   */
  field?: string;
  eyebrow?: string;
  /** "Value used in this field" — editable when `onValueChange` is given. */
  value?: string;
  onValueChange?: (value: string) => void;
  chips?: SourceChip[];
  /** The uploaded document to show; `null` when nothing was uploaded for this field yet. */
  file: StoredFileRef | null;
  imageAlt: string;
  note?: string;
  /** Where "Replace" / "Upload" go — the intake step of this draft. */
  uploadHref: string;
};

/**
 * Whether the source rail is showing.
 *
 * From `xl` it is simply a column of the layout — always there, never collapsed, because
 * the document is the point of these screens and one more thing to open and shut is one
 * too many (owner, 2026-08-18). Below `xl` there is no room for a permanent column, so it
 * is a sheet that stays shut until "View source document" asks for it.
 */
export function useSourceOpenState(): [boolean, (open: boolean) => void] {
  const wide = useSourceDock();
  const inCorrection = useInCorrection();
  const onDemand = useSourcesOnDemand();
  const off = useSourcesOff();
  const docked = wide && !inCorrection && !onDemand;
  const [sheetOpen, setSheetOpen] = React.useState(false);
  return [!off && (docked || sheetOpen), setSheetOpen];
}

/**
 * The uploaded document beside the form, plus the value box for the field being checked
 * against it.
 *
 * From `xl` it is a permanent column of the shell beside the form, so the form is pushed
 * rather than covered and the sticky footer keeps its own width. Below `xl` there is no
 * room for a permanent column, so it is a sheet.
 *
 * With nothing uploaded it stays in place as an empty state rather than disappearing: a
 * person who skipped intake has no other way of learning that these fields can be read
 * off a document, and the rail is where that offer belongs (owner, 2026-08-18). What it
 * must not do is imply a document is there — so the empty state names the gap and offers
 * the upload, and no chip, filename or preview is drawn for a file that does not exist.
 */
/** This browser's choice to keep the docked panel collapsed or open (a UI preference). */
const COLLAPSE_KEY = "dristi.filing.sourcePanel";

export function SourcePanel(props: SourcePanelProps) {
  const t = useTranslations();
  // Hooks run before the early return below, in the same order every render.
  const off = useSourcesOff();
  /*
   * In a correction round the screen already spends its width on three panes (sections,
   * form, resolution queue), so the source rail gives up its column and stays a sheet —
   * opened on request, exactly as it behaves below `xl` in the ordinary flow.
   */
  const wide = useSourceDock();
  const inCorrection = useInCorrection();
  const onDemand = useSourcesOnDemand();
  const docked = wide && !inCorrection && !onDemand;
  const roomy = useRoomForLabelledNav();
  const slot = useSourceRailSlot();
  const { foldNav } = useChrome();
  // "View uploaded documents" takes the rail's column while it is open.
  const docsRail = useDocumentsRail();
  const rail = useRailWidth();

  /*
   * Docked, the panel collapses to a strip at the form's edge and opens again from it: one
   * control in one place, never a "View document" button on every heading (owner,
   * 2026-12-02). The choice is this browser's, kept across sections and visits; until it
   * is made, the panel opens only when there is a document to show.
   */
  const pref = useLocalStorageValue(COLLAPSE_KEY);
  const collapsed = pref ? pref === "collapsed" : !props.file;
  const setCollapsedPref = (c: boolean) =>
    writeLocalStorageValue(COLLAPSE_KEY, c ? "collapsed" : "expanded");
  const showingDocked = docked && !!slot && !docsRail.open;
  const { setCollapsed } = useSourceCollapse();
  React.useEffect(() => {
    setCollapsed(showingDocked && collapsed);
    return () => setCollapsed(false);
  }, [showingDocked, collapsed, setCollapsed]);

  /**
   * A third column below `2xl` would leave the form too narrow to read. The nav gives up
   * its labels for it rather than the form its width — once, so a person who puts the
   * labels back is not overruled on the next render.
   */
  const crowded = docked && !roomy && !collapsed;
  const wasCrowded = React.useRef(false);
  React.useEffect(() => {
    if (crowded && !wasCrowded.current) foldNav();
    wasCrowded.current = crowded;
  }, [crowded, foldNav]);

  if (docked && docsRail.open) return null;

  if (docked && slot && collapsed) {
    const label = t("sourcePanel_showDocument");
    return createPortal(
      <aside
        aria-label={t("sourcePanel_sourceDocumentTitle", { title: props.title })}
        style={{ top: TOP_BAR_HEIGHT, height: `calc(100svh - ${TOP_BAR_HEIGHT})` }}
        className="sticky flex w-12 shrink-0 flex-col items-center self-start border-l border-hairline bg-card pt-3"
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={label}
              aria-expanded={false}
              onClick={() => setCollapsedPref(false)}
            >
              <PanelRightOpenIcon aria-hidden />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="left">{label}</TooltipContent>
        </Tooltip>
      </aside>,
      slot,
    );
  }

  if (docked && slot) {
    const hide = t("sourcePanel_hideDocument");
    return createPortal(
      <aside
        aria-label={
          props.field
            ? t("sourcePanel_sourceForField", { field: props.field })
            : t("sourcePanel_sourceDocumentTitle", { title: props.title })
        }
        style={{
          top: TOP_BAR_HEIGHT,
          height: `calc(100svh - ${TOP_BAR_HEIGHT})`,
          ...(rail.width ? { width: rail.width } : {}),
        }}
        className="sticky flex w-(--source-panel-w) shrink-0 flex-col self-start overflow-y-auto border-l border-hairline bg-card"
      >
        {rail.handle}
        <SourcePanelBody
          {...props}
          trailing={
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="shrink-0"
                  aria-label={hide}
                  aria-expanded
                  onClick={() => setCollapsedPref(true)}
                >
                  <PanelRightCloseIcon aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="left">{hide}</TooltipContent>
            </Tooltip>
          }
        />
      </aside>,
      slot,
    );
  }

  if (!props.open) return null;

  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto data-[side=right]:w-full sm:max-w-md [&>[data-slot=sheet-close]]:z-20"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>
            {props.field
              ? t("sourcePanel_sourceForField", { field: props.field })
              : t("sourcePanel_sourceDocumentTitle", { title: props.title })}
          </SheetTitle>
          <SheetDescription>{t("sourcePanel_theUploadedDocumentThisValueWas")}</SheetDescription>
        </SheetHeader>
        <SourcePanelBody {...props} />
      </SheetContent>
    </Sheet>
  );
}

/**
 * The rail with nothing behind it yet. It states the gap in the person's own terms —
 * this field could have been filled from a document — and carries the one action that
 * closes it. Nothing here pretends a document exists: no chip, no filename, no preview
 * frame standing in for a page that was never uploaded.
 */
function SourceEmptyState({ uploadHref }: { uploadHref: string }) {
  const t = useTranslations();
  return (
    <Empty className="px-6 py-10">
      <EmptyHeader>
        {/* 32px is the DS default; in a 320px rail the mark carries the state, so it
            takes the next step up rather than reading as a stray glyph. */}
        <EmptyMedia variant="icon" className="mb-3 size-12 [&_svg]:size-6">
          <FileUpIcon aria-hidden />
        </EmptyMedia>
        <EmptyTitle className="text-body font-semibold">
          {t("sourcePanel_nothingUploadedYet")}
        </EmptyTitle>
        <EmptyDescription className="text-body-compact">
          {t("sourcePanel_uploadTheDocumentAndWeFill")}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button asChild variant="outline">
          <Link href={uploadHref}>
            <UploadIcon data-icon="inline-start" aria-hidden />
            {t("sourcePanel_addDocuments")}
          </Link>
        </Button>
      </EmptyContent>
    </Empty>
  );
}

export function SourcePanelBody(
  p: SourcePanelProps & {
    /** Shown in the header before the document: the way back to a list it was opened from. */
    onBack?: () => void;
    backLabel?: string;
    /** A control at the header's end (the documents rail's close button). */
    trailing?: React.ReactNode;
  },
) {
  const t = useTranslations();
  // Every page, so a several-page PDF reads as itself, not as its first page.
  const preview = useFilePages(p.file);
  const pages = preview.status === "ready" ? preview.pages : [];
  const fileUrl = preview.status === "ready" ? preview.fileUrl : null;
  const tabs = p.chips && p.chips.length > 1 ? p.chips : null;
  const active = tabs?.find((c) => c.active)?.id;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/*
        The header is the document. With more than one, the tabs are the header: they say
        which one is showing and switch it, by the document's name, never its file name
        (owner, 2026-12-02). No icon tile and no "Source document" label above it: the
        rail beside the form already says what it is.
      */}
      <div
        className={cn("sticky top-0 z-10 flex shrink-0 items-center gap-2 bg-card px-4", "py-3")}
      >
        {p.onBack ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="shrink-0"
            onClick={p.onBack}
            aria-label={p.backLabel}
          >
            <ArrowLeftIcon aria-hidden />
          </Button>
        ) : null}
        {tabs ? (
          /* A dropdown, not tabs: it holds any number of documents and any length of
             name in the panel's width (owner, 2026-12-02). */
          <Select value={active} onValueChange={(id) => tabs.find((c) => c.id === id)?.onClick()}>
            {/* Reads as a control, not a title: the DS select on a soft fill instead of
                its field border (lighter beside the page), with how many documents it holds
                beside the chevron. The DS has no borderless select yet. */}
            <SelectTrigger
              aria-label={t("sourcePanel_chooseDocument")}
              className="w-full min-w-0 flex-1 border-transparent bg-surface-sunken text-body-compact hover:bg-accent dark:bg-surface-sunken"
            >
              <SelectValue />
              <span className="ml-auto shrink-0 text-caption text-muted-foreground tabular-nums">
                {t("sourcePanel_documentCount", { count: String(tabs.length) })}
              </span>
            </SelectTrigger>
            <SelectContent position="popper" align="start">
              {tabs.map((c) => (
                <SelectItem key={c.id} value={c.id} className="text-body-compact">
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <p className="min-w-0 flex-1 truncate px-2 text-body font-semibold text-foreground">
            {p.field ?? p.chips?.[0]?.label ?? p.title}
          </p>
        )}
        {p.trailing}
      </div>

      {!p.file ? (
        <SourceEmptyState uploadHref={p.uploadHref} />
      ) : (
        <>
          {p.field && p.onValueChange !== undefined ? (
            <Field className="shrink-0 gap-2 px-6 pt-4">
              <FieldLabel className="text-caption text-muted-foreground">
                {t("sourcePanel_valueUsedInThisField")}
              </FieldLabel>
              <Input value={p.value ?? ""} onChange={(e) => p.onValueChange?.(e.target.value)} />
              <FieldDescription>{t("sourcePanel_correctItHereIfWeMisread")}</FieldDescription>
            </Field>
          ) : null}

          {/* The page takes the rail's height: it is what the filer is reading from. */}
          {preview.status === "loading" ? (
            <Skeleton className="mx-4 mt-2 min-h-80 flex-1 rounded-lg" />
          ) : pages.length > 0 ? (
            <ZoomablePreview
              key={p.file.id}
              pages={pages}
              alt={p.imageAlt}
              fileUrl={fileUrl}
              /* An inset well inside the white panel: the panel keeps its own lifted
                 surface beside the warm canvas instead of reading as more canvas. */
              className="mx-4 mt-2 min-h-80 flex-1 rounded-lg border border-hairline"
            />
          ) : (
            <div className="mx-4 mt-2 flex min-h-48 flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-hairline bg-surface-sunken text-muted-foreground">
              <FileTextIcon className="size-8" aria-hidden />
              <p className="text-body-compact">{p.file.name}</p>
              <p className="text-caption">{t("sourcePanel_noPreviewForThisFileType")}</p>
              {fileUrl ? (
                <Button asChild variant="outline" size="sm" className="mt-2">
                  <a href={fileUrl} target="_blank" rel="noreferrer">
                    {t("sourcePanel_openOriginalSourceDocument")}
                    <ArrowUpRightIcon data-icon="inline-end" aria-hidden />
                  </a>
                </Button>
              ) : null}
            </div>
          )}

          {/* The file under the page, as facts, and Replace beside them: rare, so small. */}
          <div className="flex shrink-0 flex-col gap-2 px-5 py-4">
            {p.note ? <p className="text-caption text-muted-foreground">{p.note}</p> : null}
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-body-compact text-foreground" title={p.file.name}>
                  {p.file.name}
                </p>
                {p.file.size > 0 ? (
                  <p className="text-caption text-muted-foreground tabular-nums">
                    {formatBytes(p.file.size)}
                  </p>
                ) : null}
              </div>
              <Button asChild variant="outline" size="sm" className="shrink-0">
                <Link href={p.uploadHref}>
                  <UploadIcon data-icon="inline-start" aria-hidden />
                  {t("sourcePanel_replace")}
                </Link>
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** Pill button that re-opens a closed source panel ("View source document"). */
export function ViewSourceButton({
  onClick,
  className,
}: {
  onClick: () => void;
  className?: string;
}) {
  const t = useTranslations();
  const off = useSourcesOff();
  if (off) return null;
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onClick}
      className={cn(
        "rounded-full text-primary max-sm:h-10 max-sm:w-full max-sm:rounded-lg max-sm:text-body-compact",
        className,
      )}
    >
      <FileTextIcon data-icon="inline-start" aria-hidden />
      {t("sourcePanel_viewSourceDocument")}
    </Button>
  );
}
