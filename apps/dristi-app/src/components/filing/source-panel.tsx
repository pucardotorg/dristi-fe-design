"use client";

/**
 * A section's documents, beside its form: the in-place shortcut to that section's slots,
 * for every record of it (each cheque's cheque and memo, each notice's papers, each
 * complainant's ID card, the Vakalatnamas), grouped by record and following the record on
 * screen. Every act writes to the same slot the Documents step shows
 * (`use-document-slots.tsx`), and no file act leaves the page.
 *
 * - It opens beside the form by default (owner, 2026-12-03). Closed, it is a slim strip
 *   with one icon button, never vertical text, marked with a dot while a required
 *   document is missing. The choice to keep it closed is remembered in this browser.
 * - Open, it lists every record's slot rows, in the list's order, with Add file in place;
 *   a row with a file shows its page as its tile. Adding a file leaves the list where it
 *   is, and a row that opens up (a new record, the PoA's once there is one) arrives
 *   marked, so nothing needed is missed (option A, owner 2026-12-03).
 * - Pressing a tile opens the file as a step into the panel: "‹ Documents" in its header
 *   and each document still to add as a pill under it (one press to its file picker),
 *   the page in an inset well with a small floating zoom pill, and the file with a quiet
 *   Replace (the picker, in place) and Remove under it, with the same Natively digital
 *   switch as the Documents step.
 * - Pressing the section's count marks what is missing here too ("Required" on each
 *   empty required row), and the way into a closed panel wears a red ring and a count.
 * - The Documents step and the start screen use the same panel to view one document,
 *   with a switcher in its header (`viewer`).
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
  ChevronLeftIcon,
  FileTextIcon,
  FilesIcon,
  PanelRightCloseIcon,
  PlusIcon,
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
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
import { DigitalReadout, DigitalSwitch } from "@/components/filing/documents/digital-switch";
import { SlotRow, type SlotAccess } from "@/components/filing/documents/slot-row";
import type { DocumentSlots } from "@/components/filing/documents/use-document-slots";
import { useSourceCollapse, useSourceRailSlot } from "@/components/filing/filing-shell";
import { useMissingDocuments, useMissingFields } from "@/components/filing/missing-fields";
import { useInCorrection } from "@/components/filing/posture";
import { useRailWidth } from "@/components/filing/rail-width";
import { ZoomablePreview } from "@/components/filing/zoomable-preview";
import { useChrome } from "@/components/shell/chrome";

/** One record's documents in the panel ("Cheque 2"), or the whole case's. */
export type PanelGroup = {
  key: string;
  /** Shown only when there are several records to tell apart. */
  label?: string;
  /** The record on screen, which the panel follows. */
  current: boolean;
  items: ChecklistItem[];
};

export type SourcePanelProps = {
  /** Every document the panel offers, in the list's order. */
  items: ChecklistItem[];
  /** The same documents by record; one unlabelled group when absent. */
  groups?: PanelGroup[];
  slots: DocumentSlots;
  /** What may be done to a document; everything by default. */
  accessOf?: (item: ChecklistItem) => SlotAccess;
  /** Below the dock, or with no room for it: whether the sheet is open. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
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

/**
 * An outline button sitting on a warm container: a white chip lifted by a soft shadow
 * with a hairline edge, rather than the dark input stroke, which reads pasted on.
 */
const RAISED_ON_WARM = "border-hairline shadow-raised";

/** The way into the panel, once the count has been pressed and documents are still missing. */
const FLAGGED_RING = "ring-2 ring-destructive ring-offset-2 ring-offset-card";

/** How many required documents are missing, on the way into the panel, as the bell counts. */
function MissingBadge({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span
      aria-hidden
      className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-caption leading-none font-semibold text-destructive-foreground tabular-nums ring-2 ring-card"
    >
      {count}
    </span>
  );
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

  const pref = useLocalStorageValue(COLLAPSE_KEY);
  /* Open until the person closes it (owner, 2026-12-03). */
  const collapsed = props.viewer ? !props.activeId : pref === "collapsed";
  const missing = props.items.filter((x) => x.required && !x.file).length;
  const toAdd = props.items.filter(
    (x) => x.required && !x.file && (props.accessOf?.(x) ?? "edit") === "edit",
  ).length;
  /* The section's pill counts the documents left with its fields; once the fields are
     done, pressing it opens the list at the first document left. */
  const [seek, setSeek] = React.useState(false);
  useMissingDocuments(
    props.viewer ? 0 : toAdd,
    () => {
      if (dockable && slot) writeLocalStorageValue(COLLAPSE_KEY, "expanded");
      else if (docked && slot) setSheetOpen(true);
      else props.onOpenChange(true);
      setSeek(true);
    },
    // Fields are still left: open the column beside them, never a sheet over them.
    () => {
      if (dockable && slot) writeLocalStorageValue(COLLAPSE_KEY, "expanded");
    },
  );
  /* The count was pressed: what is still missing is marked, here and on the way in. */
  const revealed = !!useMissingFields()?.revealed;
  const flagged = !props.viewer && revealed;
  const seeking = { seek, onSought: () => setSeek(false) };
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
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  ref={stripRef}
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-expanded={!dockable ? sheetOpen : false}
                  aria-label={
                    missing ? t("sourcePanel_documentsMissing", { count: String(missing) }) : label
                  }
                  onClick={() => (dockable ? setOpenPref(true) : setSheetOpen(true))}
                  className={cn("relative", flagged && missing && FLAGGED_RING)}
                >
                  <FilesIcon aria-hidden />
                  <MissingBadge count={missing} />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="left">
                {missing ? t("sourcePanel_documentsMissing", { count: String(missing) }) : label}
              </TooltipContent>
            </Tooltip>
          </aside>,
          slot,
        )}
        {!dockable ? (
          <PanelSheet
            {...props}
            {...seeking}
            flagged={flagged}
            open={sheetOpen}
            onOpenChange={setSheetOpen}
            headRef={headRef}
          />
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
          {...seeking}
          flagged={flagged}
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
      {...seeking}
      flagged={flagged}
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

function PanelSheet({ headRef, ...props }: BodyProps) {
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
          <SheetDescription>
            {props.groups?.find((g) => g.current)?.label ?? t("sourcePanel_documents")}
          </SheetDescription>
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

type BodyProps = SourcePanelProps & {
  trailing?: React.ReactNode;
  headRef: React.RefObject<HTMLDivElement | null>;
  /** The pill asked for the first document left: show the list there, then `onSought`. */
  seek?: boolean;
  onSought?: () => void;
  /** The section's count was pressed: required slots still empty say so. */
  flagged?: boolean;
};

function PanelBody(props: BodyProps) {
  return props.viewer ? <ViewerBody {...props} /> : <ListBody {...props} />;
}

const NONE: ReadonlySet<string> = new Set();

/** How long a row that has just arrived stays marked before it fades. */
const ARRIVAL_MS = 1600;

/**
 * Rows that have just appeared in the list — a new record's documents, or the PoA's once
 * the form says there is one — so a slot that opens up is seen (owner, 2026-12-03). Rows
 * that appear while a file is open are kept until the list is back (`away`). Nothing is
 * marked when the panel first shows.
 */
function useArrivals(items: ChecklistItem[], away: boolean) {
  const known = React.useRef<Set<string> | null>(null);
  const unseen = React.useRef(new Set<string>());
  const [arrived, setArrived] = React.useState<ReadonlySet<string>>(NONE);
  const all = items.map((x) => x.id).join("|");
  const empty = items
    .filter((x) => !x.file)
    .map((x) => x.id)
    .join("|");

  React.useEffect(() => {
    const now = new Set(all ? all.split("|") : []);
    const before = known.current;
    known.current = now;
    if (!before) return;
    // Only empty rows: a filled row that appears is a file the person just put there.
    const fresh = (empty ? empty.split("|") : []).filter((id) => !before.has(id));
    if (away) {
      fresh.forEach((id) => unseen.current.add(id));
      return;
    }
    const show = [...fresh, ...unseen.current].filter((id) => now.has(id));
    unseen.current.clear();
    if (show.length) setArrived(new Set(show));
  }, [all, empty, away]);

  React.useEffect(() => {
    if (!arrived.size) return;
    const timer = window.setTimeout(() => setArrived(NONE), ARRIVAL_MS);
    return () => window.clearTimeout(timer);
  }, [arrived]);

  return [arrived, setArrived] as const;
}

/**
 * A section's panel: the list first (owner, 2026-12-03). Every record's documents stay
 * listed in the list's order, and a row that has a file shows its page as its tile, so
 * adding a file never takes the list away. Pressing a tile opens the file as a step into
 * the panel, with the way back to the list in the header, and the count of what is still
 * to add beside it, so a document asked for while the file is open is not missed.
 */
function ListBody({ headRef, trailing, seek, onSought, flagged, ...p }: BodyProps) {
  const t = useTranslations();
  const { items, slots } = p;
  const accessOf = p.accessOf ?? (() => "edit" as const);
  const groups: PanelGroup[] = p.groups ?? [{ key: "all", current: true, items }];
  const labelled = groups.some((g) => g.label);
  const here: PanelGroup | undefined = groups.find((g) => g.current) ?? groups[0];
  const listRef = React.useRef<HTMLDivElement>(null);
  const backRef = React.useRef<HTMLButtonElement>(null);

  // The file open, on the record it was opened from: another record's tab shows the list.
  const [open, setOpen] = React.useState<{ id: string; on: string } | null>(null);
  // While the pill seeks the first document left, the list shows.
  const viewing =
    !seek && open && open.on === (here?.key ?? "")
      ? (items.find((x) => x.id === open.id && x.file) ?? null)
      : null;
  const missing = items.filter((x) => x.required && !x.file && accessOf(x) === "edit");
  const [arrived, setArrived] = useArrivals(items, !!viewing);

  const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scrollTo = (selector: string, block: ScrollLogicalPosition) =>
    listRef.current
      ?.querySelector<HTMLElement>(selector)
      ?.scrollIntoView({ block, behavior: still() ? "auto" : "smooth" });

  // The record on screen changes: its documents come into view.
  React.useEffect(() => {
    if (labelled && here) scrollTo(`[data-panel-group="${here.key}"]`, "start");
  }, [labelled, here?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rows that arrived come into view.
  React.useEffect(() => {
    const [first] = arrived;
    if (first) scrollTo(`[data-panel-row="${first}"]`, "nearest");
  }, [arrived]); // eslint-disable-line react-hooks/exhaustive-deps

  // The pill asked for the first document left: the list, that row, its Add file.
  React.useEffect(() => {
    if (!seek) return;
    const frame = requestAnimationFrame(() => {
      setOpen(null);
      const row = listRef.current?.querySelector<HTMLElement>("[data-missing-slot]");
      const id = row?.closest<HTMLElement>("[data-panel-row]")?.dataset.panelRow;
      if (row && id) {
        row.scrollIntoView({ block: "center", behavior: still() ? "auto" : "smooth" });
        row.querySelector<HTMLElement>("button:not([disabled])")?.focus({ preventScroll: true });
        setArrived(new Set([id]));
      }
      onSought?.();
    });
    return () => cancelAnimationFrame(frame);
  }, [seek]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Focus follows the step: into the viewer, onto its way back; back on the list, onto
     the row that was open, so the list is where it was left. */
  const focusAfter = React.useRef<{ to: "back" } | { to: "row"; id: string } | null>(null);
  const viewingId = viewing?.id ?? null;
  React.useEffect(() => {
    const next = focusAfter.current;
    focusAfter.current = null;
    if (!next) return;
    if (next.to === "back") {
      backRef.current?.focus({ preventScroll: true });
      return;
    }
    const row = listRef.current?.querySelector<HTMLElement>(`[data-panel-row="${next.id}"]`);
    row?.scrollIntoView({ block: "nearest" });
    (row?.querySelector<HTMLElement>("button") ?? headRef.current)?.focus({
      preventScroll: true,
    });
  }, [viewingId, headRef]);

  const show = (id: string) => {
    focusAfter.current = { to: "back" };
    setOpen({ id, on: here?.key ?? "" });
  };
  const back = () => {
    if (viewing) focusAfter.current = { to: "row", id: viewing.id };
    setOpen(null);
  };

  const row = (item: ChecklistItem, inContext: boolean) => (
    <div key={item.id} data-panel-row={item.id}>
      <SlotRow
        nameInContext={inContext}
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
        onView={() => show(item.id)}
        flagged={flagged}
        // A row that has just arrived wears the focus ring, then lets it fade (the row
        // fades its ring slowly and its hover quickly).
        className={arrived.has(item.id) ? "ring-3 ring-focus-ring" : undefined}
      />
    </div>
  );

  if (viewing) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex shrink-0 items-center gap-2 py-3 pr-4 pl-2">
          <div
            ref={headRef}
            tabIndex={-1}
            className="flex min-w-0 flex-1 items-center outline-none"
          >
            <Button
              ref={backRef}
              type="button"
              variant="ghost"
              onClick={back}
              aria-label={t("sourcePanel_backToDocuments")}
              className="min-w-0 gap-1 pr-3 pl-2 text-body-compact font-semibold max-sm:h-11"
            >
              <ChevronLeftIcon data-icon="inline-start" aria-hidden />
              <span className="truncate">{t("sourcePanel_documents")}</span>
            </Button>
          </div>
          {trailing}
        </div>
        {/* What is still to add, each one press from its file picker, so a document can be
            added while this one stays open for reading (owner, 2026-12-03). */}
        {missing.length ? (
          <ul
            aria-label={t("sourcePanel_stillToAdd")}
            className="flex shrink-0 flex-wrap gap-2 px-4 pb-3"
          >
            {missing.map((x) => (
              <li key={x.id} className="min-w-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => slots.choose(x)}
                  aria-label={t("sourcePanel_addName", { name: x.name })}
                  className={cn(
                    "h-10 max-w-full rounded-full border-dashed text-body-compact max-sm:h-11",
                    flagged ? "border-destructive" : "border-input",
                  )}
                >
                  <PlusIcon data-icon="inline-start" aria-hidden />
                  <span className="truncate">{x.name}</span>
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <h2 className="shrink-0 truncate px-5 pb-1 text-body font-semibold text-foreground">
          {viewing.name}
        </h2>
        <DocumentView item={viewing} slots={slots} accessOf={p.accessOf} />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 px-4 py-3">
        <div ref={headRef} tabIndex={-1} className="flex min-w-0 flex-1 items-center outline-none">
          <h2 className="min-w-0 truncate px-1 text-body font-semibold text-foreground">
            {t("sourcePanel_documents")}
          </h2>
        </div>
        {trailing}
      </div>

      {/* Kept for a future read result or provenance marker; nothing here today. */}
      <div data-slot="read-result" aria-hidden className="shrink-0" />

      <div
        ref={listRef}
        className="flex min-h-0 flex-1 scroll-pt-2 flex-col gap-6 overflow-y-auto px-4 pt-2 pb-4"
      >
        {groups
          .filter((g) => g.items.length > 0)
          .map((g) => (
            <div key={g.key} data-panel-group={g.key} className="flex flex-col gap-3">
              {labelled && g.label ? <GroupHeading group={g} /> : null}
              {g.items.map((x) => row(x, labelled && !!g.label))}
            </div>
          ))}
      </div>
    </div>
  );
}

/**
 * A record's label over its rows. The record on screen is marked, so with two
 * complainants it is plain which rows belong to the tab being filled; beside it, its
 * required documents added of those required.
 */
function GroupHeading({ group }: { group: PanelGroup }) {
  const t = useTranslations();
  const required = group.items.filter((x) => x.required);
  const done = required.filter((x) => x.file).length;
  return (
    <div className="flex items-center gap-2">
      <h3
        className={cn(
          "flex min-w-0 flex-1 items-center gap-2 text-body-compact font-semibold",
          group.current ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {group.current ? (
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-primary" />
        ) : null}
        <span className="truncate">{group.label}</span>
        {group.current ? <span className="sr-only">{t("sourcePanel_onScreen")}</span> : null}
      </h3>
      {required.length ? (
        <span className="shrink-0 text-body-compact text-muted-foreground tabular-nums">
          {t("sourcePanel_doneOfTotal", { done: String(done), total: String(required.length) })}
        </span>
      ) : null}
    </div>
  );
}

/**
 * The Documents step's and the start screen's viewer: one document at a time, with a
 * switcher of the others in its header.
 */
function ViewerBody({ headRef, trailing, ...p }: BodyProps) {
  const t = useTranslations();
  const { items, slots } = p;
  const accessOf = p.accessOf ?? (() => "edit" as const);
  const groups: PanelGroup[] = p.groups ?? [{ key: "all", current: true, items }];
  const labelled = groups.some((g) => g.label);

  const active = items.find((x) => x.id === p.activeId) ?? items.find((x) => x.file) ?? items[0];
  const choose = (id: string) => p.onActiveChange?.(id);
  /** The record the document on show belongs to. */
  const home = active ? groups.find((g) => g.items.some((x) => x.id === active.id)) : undefined;

  /** `inContext`: the record's label is shown above, so the row drops it from the name. */
  const row = (item: ChecklistItem, inContext = false) => (
    <SlotRow
      key={item.id}
      nameInContext={inContext}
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
    />
  );

  const fullName = (x: ChecklistItem, name = x.name) =>
    x.file ? name : t("sourcePanel_nameNotAdded", { name });
  /* Under a record's label an option drops the record ("Cheque" under "Cheque 1"); the
     closed trigger has no label beside it, so it keeps the full name. */
  const option = (x: ChecklistItem, underLabel = false) => (
    <SelectItem key={x.id} value={x.id} className="text-body-compact">
      {fullName(x, underLabel ? x.shortName : x.name)}
    </SelectItem>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* The header names what is on show: the switcher when there are several, the
          document's name when there is one. */}
      <div className="flex shrink-0 items-center gap-2 px-4 py-3">
        <div ref={headRef} tabIndex={-1} className="flex min-w-0 flex-1 items-center outline-none">
          {active && items.length > 1 ? (
            <Select value={active.id} onValueChange={choose}>
              {/* Reads as a control, not a title: the DS select on a soft fill instead of
                  its field border, lighter beside the page. */}
              <SelectTrigger
                aria-label={t("sourcePanel_chooseDocument")}
                className="w-full min-w-0 flex-1 border-transparent bg-surface-sunken text-body-compact hover:bg-accent max-sm:h-11 dark:bg-surface-sunken"
              >
                <SelectValue>{fullName(active)}</SelectValue>
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                {labelled
                  ? groups.map((g) => (
                      <SelectGroup key={g.key}>
                        {g.label ? (
                          <SelectLabel className="text-body-compact">{g.label}</SelectLabel>
                        ) : null}
                        {g.items.map((x) => option(x, !!g.label))}
                      </SelectGroup>
                    ))
                  : items.map((x) => option(x))}
              </SelectContent>
            </Select>
          ) : (
            <h2 className="min-w-0 truncate px-1 text-body font-semibold text-foreground">
              {active ? active.name : t("sourcePanel_documents")}
            </h2>
          )}
        </div>
        {trailing}
      </div>

      {/* Kept for a future read result or provenance marker; nothing here today. */}
      <div data-slot="read-result" aria-hidden className="shrink-0" />

      {!active ? null : active.file ? (
        <DocumentView item={active} slots={slots} accessOf={p.accessOf} />
      ) : (
        /* A missing document comes with the rest of its record (Cheque 2's memo with
           Cheque 2), the one chosen first, so the panel is never one row over a void. */
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-2 pb-4">
          {labelled && home?.label ? (
            <h3 className="text-body-compact font-semibold text-muted-foreground">{home.label}</h3>
          ) : null}
          {[active, ...(home?.items.filter((x) => x.id !== active.id) ?? [])].map((x) =>
            row(x, labelled && !!home?.label),
          )}
        </div>
      )}
    </div>
  );
}

/** The page in its well, then the file under it with what can be done to it. */
function DocumentView({
  item,
  slots,
  accessOf,
}: Pick<SourcePanelProps, "slots" | "accessOf"> & { item: ChecklistItem }) {
  const t = useTranslations();
  const preview = useFilePages(item.file);
  const pages = preview.status === "ready" ? preview.pages : [];
  const fileUrl = preview.status === "ready" ? preview.fileUrl : null;
  const file = item.file;
  const editable = (accessOf?.(item) ?? "edit") === "edit";
  const confirming = slots.confirming === item.id;
  if (!file) return null;

  /* The same flag as the Documents step's row, and hidden on the same terms: while the
     file is still saving or its save failed, and when the deployment does not ask. */
  const settled = !item.syncing && !item.syncError;
  let digital: React.ReactNode = null;
  if (NATIVELY_DIGITAL && editable && item.rowId && settled) {
    digital = (
      <DigitalSwitch
        checked={item.digital}
        onChange={(v) => slots.setDigital(item, v)}
        name={item.name}
      />
    );
  } else if (NATIVELY_DIGITAL && !editable && item.digital) {
    digital = <DigitalReadout />;
  }

  return (
    <>
      {/* The page takes the panel's height, in an inset well: the panel keeps its own
          white surface instead of reading as more canvas. */}
      {preview.status === "loading" ? (
        <Skeleton className="mx-4 mt-2 min-h-80 flex-1 rounded-xl" />
      ) : pages.length > 0 ? (
        <ZoomablePreview
          key={file.id}
          pages={pages}
          alt={item.name}
          fileUrl={fileUrl}
          className="mx-4 mt-2 min-h-80 flex-1 rounded-xl border border-hairline"
        />
      ) : (
        <div className="mx-4 mt-2 flex min-h-48 flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-hairline bg-surface-sunken p-4 text-center text-muted-foreground">
          <FileTextIcon className="size-8" aria-hidden />
          <p className="text-body-compact break-all text-foreground">{file.name}</p>
          <p className="text-body-compact">{t("sourcePanel_noPreviewForThisFileType")}</p>
          {fileUrl ? (
            <Button asChild variant="outline" className="mt-2 max-sm:h-11">
              <a href={fileUrl} target="_blank" rel="noreferrer">
                {t("sourcePanel_openOriginalSourceDocument")}
                <ArrowUpRightIcon data-icon="inline-end" aria-hidden />
              </a>
            </Button>
          ) : null}
        </div>
      )}

      {/* The file under the page, in a light container of its own so it groups apart from
          the page above and the filing's footer beside it (owner, 2026-12-03): its name
          and size as one quiet line, then one row of what can be done — Natively digital
          on the left, Replace (rare, so outline) and a quieter Remove on the right. Asking
          to remove turns the same container red, as the Documents step's row does. */}
      <div
        className={cn(
          /* Padding at least the corner radius, so the content sits concentric in it. */
          "mx-4 mt-3 mb-4 flex shrink-0 flex-col gap-3 rounded-xl p-4",
          confirming ? "bg-destructive-muted" : "bg-surface-sunken",
        )}
      >
        {confirming ? (
          <ConfirmRemove
            name={item.name}
            fileName={file.name}
            onBack={() => slots.setConfirming(null)}
            onRemove={() => slots.remove(item)}
          />
        ) : (
          <>
            <p className="flex min-w-0 gap-1 text-body-compact" title={file.name}>
              <span className="min-w-0 truncate font-medium text-foreground">{file.name}</span>
              {file.size > 0 ? (
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  · {formatBytes(file.size)}
                </span>
              ) : null}
            </p>
            {editable || digital !== null ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {digital}
                {editable ? (
                  /* The bin's glyph, not its hit area, meets the container's edge. */
                  <div className="-mr-3 ml-auto flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => slots.choose(item)}
                      aria-label={t("slotRow_replaceName", { name: item.name })}
                      className={cn(RAISED_ON_WARM, "max-sm:h-11")}
                    >
                      {t("slotRow_replace")}
                    </Button>
                    <Tooltip>
                      <TooltipTrigger asChild>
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
                      </TooltipTrigger>
                      <TooltipContent>{t("slotRow_remove")}</TooltipContent>
                    </Tooltip>
                  </div>
                ) : null}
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
  fileName,
  onBack,
  onRemove,
}: {
  name: string;
  fileName: string;
  onBack: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations();
  const backRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => backRef.current?.focus(), []);
  return (
    <div
      className="flex flex-col gap-3"
      onKeyDown={(e) => {
        if (e.key === "Escape") onBack();
      }}
    >
      {/* The same two bands as the file it stands in for (a line, then the controls), so
          the container changes colour without changing size. The red fill says the risk;
          the words stay in the ink colour. */}
      <p className="truncate text-body-compact font-medium text-foreground" title={fileName}>
        {t("slotRow_removeAsk", { name })}
      </p>
      <div className="flex items-center justify-end gap-2">
        <Button
          ref={backRef}
          type="button"
          variant="outline"
          onClick={onBack}
          className={cn(RAISED_ON_WARM, "max-sm:h-11")}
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
  const ctx = useMissingFields();
  const missing = ctx?.documents ?? 0;
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      aria-haspopup="dialog"
      aria-label={
        missing ? t("sourcePanel_documentsMissing", { count: String(missing) }) : undefined
      }
      className={cn(
        "relative max-sm:h-11 max-sm:w-full",
        ctx?.revealed && missing && FLAGGED_RING,
        className,
      )}
    >
      <FilesIcon data-icon="inline-start" aria-hidden />
      {t("sourcePanel_documents")}
      <MissingBadge count={missing} />
    </Button>
  );
}
