"use client";

/**
 * A section's documents, beside its form: the in-place shortcut to that section's slots
 * for the record on screen (Cheque 2's cheque and memo, the notice's papers, a
 * complainant's ID card, the Vakalatnama). Every act writes to the same slot the
 * Documents step shows (`use-document-slots.tsx`), and no file act leaves the page.
 *
 * - With no file it is a labelled strip at the form's edge. Opened, it lists the
 *   section's slot rows with Add file in place — no "Nothing uploaded yet" and no link
 *   away.
 * - With a file it is the viewer, with a switcher when there are several documents, and
 *   Replace (the picker, in place) and Remove under the page.
 * - The Documents step uses the same panel to view one document (`viewer`).
 *
 * From `xl` it is a column of the shell beside the form, as wide as the person drags it
 * (`rail-width.tsx`); when the form would drop below its floor it stays a strip and opens
 * as a sheet, as it does below `xl`.
 *
 * Under the header is room for a future read result or provenance marker. It holds
 * nothing today, and no copy promises reading.
 */

import * as React from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRightIcon,
  FileTextIcon,
  FilesIcon,
  PanelRightCloseIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { NATIVELY_DIGITAL } from "@/lib/filing/config";
import type { ChecklistItem } from "@/lib/filing/document-checklist";
import { formatBytes, useFilePages } from "@/lib/filing/files";
import { useRoomForLabelledNav, useSourceDock } from "@/hooks/use-min-width";
import { useLocalStorageValue, writeLocalStorageValue } from "@/hooks/use-local-storage-value";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TOP_BAR_HEIGHT } from "@/components/filing/chrome";
import { SlotRow, type SlotAccess } from "@/components/filing/documents/slot-row";
import type { DocumentSlots } from "@/components/filing/documents/use-document-slots";
import { useSourceCollapse, useSourceRailSlot } from "@/components/filing/filing-shell";
import { useInCorrection } from "@/components/filing/posture";
import { useRailWidth } from "@/components/filing/rail-width";
import { ZoomablePreview } from "@/components/filing/zoomable-preview";
import { useChrome } from "@/components/shell/chrome";

export type SourcePanelProps = {
  /** That section's documents for the record on screen, in the list's order. */
  items: ChecklistItem[];
  /** Whose documents they are ("Cheque 2"), under the panel's title. */
  record?: string;
  slots: DocumentSlots;
  /** What may be done to a document; everything by default. */
  accessOf?: (item: ChecklistItem) => SlotAccess;
  /** Below the dock, or with no room for it: whether the sheet is open. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A line under the page (the Advocate section's "copy the name and bar number"). */
  note?: string;
  /**
   * The Documents step: the panel only views the document pressed (`activeId`), and
   * closing it ends the panel rather than leaving a strip.
   */
  viewer?: boolean;
  activeId?: string | null;
  onActiveChange?: (id: string | null) => void;
};

/**
 * Whether the source rail is showing. From `xl` it is a column of the layout, or its
 * strip; below that it is a sheet that stays shut until "Documents" asks for it.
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

/** This browser's choice to keep the docked panel collapsed or open (a UI preference). */
const COLLAPSE_KEY = "dristi.filing.sourcePanel";

export function SourcePanel(props: SourcePanelProps) {
  const t = useTranslations();
  // Hooks run before the early return below, in the same order every render.
  const off = useSourcesOff();
  /*
   * In a correction round the screen already spends its width on three panes, so the
   * panel gives up its column and stays a sheet, opened on request.
   */
  const wide = useSourceDock();
  const inCorrection = useInCorrection();
  const rail = useRailWidth();
  const docked = wide && !inCorrection;
  // One minimum, then the strip: a rail without room for its rows is not drawn.
  const dockable = docked && rail.fits;
  const roomy = useRoomForLabelledNav();
  const slot = useSourceRailSlot();
  const { foldNav } = useChrome();
  const [sheetOpen, setSheetOpen] = React.useState(false);

  const anyFile = props.items.some((x) => x.file);
  const pref = useLocalStorageValue(COLLAPSE_KEY);
  /* Until the person chooses, the panel opens only when there is a document to show. */
  const collapsed = props.viewer ? !props.activeId : pref ? pref === "collapsed" : !anyFile;
  const showingColumn = dockable && !!slot && !collapsed;

  const { setCollapsed } = useSourceCollapse();
  React.useEffect(() => {
    setCollapsed(docked && !!slot && (collapsed || !dockable));
    return () => setCollapsed(false);
  }, [docked, dockable, slot, collapsed, setCollapsed]);

  /*
   * A third column below `2xl` leaves the form too narrow to read, so the main nav gives
   * up its labels for it — once, so a person who puts them back is not overruled.
   */
  const crowded = showingColumn && !roomy;
  const wasCrowded = React.useRef(false);
  React.useEffect(() => {
    if (crowded && !wasCrowded.current) foldNav();
    wasCrowded.current = crowded;
  }, [crowded, foldNav]);

  // Opening moves focus into the panel; collapsing returns it to the strip.
  const stripRef = React.useRef<HTMLButtonElement>(null);
  const headRef = React.useRef<HTMLDivElement>(null);
  const focusNext = React.useRef<"head" | "strip" | null>(null);
  React.useEffect(() => {
    const target = focusNext.current === "head" ? headRef.current : stripRef.current;
    if (focusNext.current && target) {
      target.focus({ preventScroll: true });
      focusNext.current = null;
    }
  });

  const setOpenPref = (open: boolean) => {
    focusNext.current = open ? "head" : "strip";
    if (props.viewer) {
      if (!open) props.onActiveChange?.(null);
      return;
    }
    writeLocalStorageValue(COLLAPSE_KEY, open ? "expanded" : "collapsed");
  };

  const label = t("sourcePanel_documents");

  /* ── Docked, collapsed: the labelled strip (sections only) ── */
  if (docked && slot && !props.viewer && (collapsed || !dockable)) {
    return (
      <>
        {createPortal(
          <aside
            aria-label={label}
            style={{ top: TOP_BAR_HEIGHT, height: `calc(100svh - ${TOP_BAR_HEIGHT})` }}
            className="sticky flex w-12 shrink-0 flex-col items-center self-start border-l border-hairline bg-card pt-3"
          >
            <Button
              ref={stripRef}
              type="button"
              variant="ghost"
              aria-expanded={!dockable ? sheetOpen : false}
              onClick={() => (dockable ? setOpenPref(true) : setSheetOpen(true))}
              className="h-auto w-10 flex-col gap-2 px-0 py-3"
            >
              <FilesIcon aria-hidden />
              <span style={{ writingMode: "vertical-rl" }} className="text-body-compact">
                {label}
              </span>
            </Button>
          </aside>,
          slot,
        )}
        {!dockable ? (
          <PanelSheet {...props} open={sheetOpen} onOpenChange={setSheetOpen} headRef={headRef} />
        ) : null}
      </>
    );
  }

  /* ── Docked, open: a column beside the form ── */
  if (showingColumn && slot) {
    const close = props.viewer ? t("sourcePanel_closeViewer") : t("sourcePanel_collapse");
    return createPortal(
      <aside
        aria-label={label}
        style={{
          top: TOP_BAR_HEIGHT,
          height: `calc(100svh - ${TOP_BAR_HEIGHT})`,
          ...(rail.width ? { width: rail.width } : {}),
        }}
        className="sticky flex w-(--source-panel-w) shrink-0 flex-col self-start border-l border-hairline bg-card"
      >
        {rail.handle}
        <PanelBody
          {...props}
          headRef={headRef}
          trailing={
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="shrink-0 text-muted-foreground"
                  aria-label={close}
                  aria-expanded={props.viewer ? undefined : true}
                  onClick={() => setOpenPref(false)}
                >
                  {props.viewer ? <XIcon aria-hidden /> : <PanelRightCloseIcon aria-hidden />}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="left">{close}</TooltipContent>
            </Tooltip>
          }
        />
      </aside>,
      slot,
    );
  }

  // The Documents step's viewer, with nothing pressed: no panel at all.
  if (props.viewer && dockable) return null;

  /* ── Below the dock: a sheet ── */
  return (
    <PanelSheet
      {...props}
      open={props.viewer ? !!props.activeId : props.open}
      onOpenChange={(open) => {
        if (props.viewer) {
          if (!open) props.onActiveChange?.(null);
        } else props.onOpenChange(open);
      }}
      headRef={headRef}
    />
  );
}

function PanelSheet({
  headRef,
  ...props
}: SourcePanelProps & { headRef: React.RefObject<HTMLDivElement | null> }) {
  const t = useTranslations();
  if (!props.open) return null;
  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <SheetContent
        side="right"
        className="w-full gap-0 data-[side=right]:w-full sm:max-w-md [&>[data-slot=sheet-close]]:z-20"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>{t("sourcePanel_documents")}</SheetTitle>
          <SheetDescription>{props.record ?? t("sourcePanel_documents")}</SheetDescription>
        </SheetHeader>
        {/* Room on the right of the header for the sheet's own close button. */}
        <PanelBody
          {...props}
          headRef={headRef}
          trailing={<span aria-hidden className="w-10 shrink-0" />}
        />
      </SheetContent>
    </Sheet>
  );
}

/* ───────────────────────────── The body ───────────────────────────── */

function PanelBody({
  headRef,
  trailing,
  ...p
}: SourcePanelProps & {
  trailing?: React.ReactNode;
  headRef: React.RefObject<HTMLDivElement | null>;
}) {
  const t = useTranslations();
  const { items, slots } = p;
  const accessOf = p.accessOf ?? (() => "edit" as const);
  const anyFile = items.some((x) => x.file);

  // The document on show: the one asked for, else the first with a file.
  const [chosen, setChosen] = React.useState<string | null>(null);
  const wanted = p.viewer ? (p.activeId ?? null) : chosen;
  const active =
    items.find((x) => x.id === wanted) ?? items.find((x) => x.file) ?? items[0] ?? null;
  const choose = (id: string) => (p.viewer ? p.onActiveChange?.(id) : setChosen(id));

  const showDocument = p.viewer || anyFile;

  const row = (item: ChecklistItem) => (
    <SlotRow
      key={item.id}
      compact
      item={item}
      access={accessOf(item)}
      problem={slots.problemOf(item.id)}
      confirming={slots.confirming === item.id}
      onChoose={() => slots.choose(item)}
      onRetry={() => slots.retry(item)}
      onAskRemove={() => slots.setConfirming(item.id)}
      onCancelRemove={() => slots.setConfirming(null)}
      onRemove={() => slots.remove(item)}
      onDrop={(dropped) => slots.drop(item, dropped)}
      onView={() => choose(item.id)}
      onDigitalChange={(v) => slots.setDigital(item, v)}
    />
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* The header names what is on show: the switcher when there are several, the
          document's name when there is one, "Documents" over the list. */}
      <div className="flex shrink-0 items-center gap-2 border-b border-hairline px-4 py-3">
        <div ref={headRef} tabIndex={-1} className="flex min-w-0 flex-1 items-center outline-none">
          {showDocument && active && items.length > 1 ? (
            <Select value={active.id} onValueChange={choose}>
              <SelectTrigger
                aria-label={t("sourcePanel_chooseDocument")}
                className="w-full min-w-0 flex-1 text-body-compact"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                {items.map((x) => (
                  <SelectItem key={x.id} value={x.id} className="text-body-compact">
                    {x.file ? x.name : t("sourcePanel_nameNotAdded", { name: x.name })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <div className="flex min-w-0 flex-col px-1">
              <h2 className="truncate text-body font-semibold text-foreground">
                {showDocument && active ? active.name : t("sourcePanel_documents")}
              </h2>
              {!showDocument && p.record ? (
                <p className="truncate text-body-compact text-muted-foreground">{p.record}</p>
              ) : null}
            </div>
          )}
        </div>
        {trailing}
      </div>

      {/* Kept for a future read result or provenance marker; nothing here today. */}
      <div data-slot="read-result" aria-hidden className="shrink-0" />

      {!showDocument || !active ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          {items.map(row)}
        </div>
      ) : active.file ? (
        <DocumentView item={active} slots={slots} accessOf={p.accessOf} note={p.note} />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">{row(active)}</div>
      )}
    </div>
  );
}

/** The page, then the file under it with what can be done to it. */
function DocumentView({
  item,
  slots,
  accessOf,
  note,
}: Pick<SourcePanelProps, "slots" | "accessOf" | "note"> & { item: ChecklistItem }) {
  const t = useTranslations();
  const preview = useFilePages(item.file);
  const pages = preview.status === "ready" ? preview.pages : [];
  const fileUrl = preview.status === "ready" ? preview.fileUrl : null;
  const file = item.file;
  const editable = (accessOf?.(item) ?? "edit") === "edit";
  const confirming = slots.confirming === item.id;
  if (!file) return null;

  return (
    <>
      {preview.status === "loading" ? (
        <Skeleton className="m-4 min-h-80 flex-1 rounded-lg" />
      ) : pages.length > 0 ? (
        <ZoomablePreview
          key={file.id}
          pages={pages}
          alt={item.name}
          fileUrl={fileUrl}
          className="min-h-80 flex-1"
        />
      ) : (
        <div className="m-4 flex min-h-48 flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-hairline bg-surface-sunken p-4 text-center text-muted-foreground">
          <FileTextIcon className="size-8" aria-hidden />
          <p className="text-body-compact break-all">{file.name}</p>
          <p className="text-body-compact">{t("sourcePanel_noPreviewForThisFileType")}</p>
          {fileUrl ? (
            <Button asChild variant="outline" className="mt-2">
              <a href={fileUrl} target="_blank" rel="noreferrer">
                {t("sourcePanel_openOriginalSourceDocument")}
                <ArrowUpRightIcon data-icon="inline-end" aria-hidden />
              </a>
            </Button>
          ) : null}
        </div>
      )}

      <div className="flex shrink-0 flex-col gap-2 border-t border-hairline px-4 py-3">
        {note ? <p className="text-body-compact text-muted-foreground">{note}</p> : null}
        {confirming ? (
          <ConfirmRemove
            name={item.name}
            onBack={() => slots.setConfirming(null)}
            onRemove={() => slots.remove(item)}
          />
        ) : (
          <>
            <div className="min-w-0">
              <p className="truncate text-body-compact text-foreground" title={file.name}>
                {file.name}
              </p>
              {file.size > 0 ? (
                <p className="text-body-compact text-muted-foreground tabular-nums">
                  {formatBytes(file.size)}
                </p>
              ) : null}
            </div>
            {editable ? (
              <div className="flex flex-wrap items-center gap-2">
                {NATIVELY_DIGITAL && item.rowId ? (
                  <label className="flex h-10 cursor-pointer items-center gap-2 pr-2 text-body-compact max-sm:h-11">
                    <Checkbox
                      checked={item.digital}
                      onCheckedChange={(v) => slots.setDigital(item, v === true)}
                    />
                    {t("slotRow_nativelyDigital")}
                  </label>
                ) : null}
                <span className="ml-auto flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => slots.choose(item)}
                    className="max-sm:h-11"
                  >
                    {t("slotRow_replace")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t("slotRow_removeName", { name: item.name })}
                    className="text-muted-foreground hover:text-destructive max-sm:size-11"
                    onClick={() => slots.setConfirming(item.id)}
                  >
                    <Trash2Icon aria-hidden />
                  </Button>
                </span>
              </div>
            ) : null}
          </>
        )}
      </div>
    </>
  );
}

function ConfirmRemove({
  name,
  onBack,
  onRemove,
}: {
  name: string;
  onBack: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations();
  const backRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => backRef.current?.focus(), []);
  return (
    <div
      className="flex flex-col gap-2"
      onKeyDown={(e) => {
        if (e.key === "Escape") onBack();
      }}
    >
      <p className="text-body-compact font-medium text-foreground">
        {t("slotRow_removeAsk", { name })}
      </p>
      <div className="flex items-center justify-end gap-2">
        <Button
          ref={backRef}
          type="button"
          variant="outline"
          onClick={onBack}
          className="max-sm:h-11"
        >
          {t("slotRow_back")}
        </Button>
        <Button
          type="button"
          variant="destructive-solid"
          onClick={onRemove}
          className="max-sm:h-11"
        >
          {t("slotRow_remove")}
        </Button>
      </div>
    </div>
  );
}

/** Opens the panel as a sheet where it is not a column ("Documents"). */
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
      onClick={onClick}
      aria-haspopup="dialog"
      className={cn("max-sm:h-11 max-sm:w-full", className)}
    >
      <FilesIcon data-icon="inline-start" aria-hidden />
      {t("sourcePanel_documents")}
    </Button>
  );
}
