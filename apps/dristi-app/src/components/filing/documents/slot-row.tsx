"use client";

/**
 * One document slot: the Documents step's row, and a section panel's row.
 *
 * The name, then one line under it — the slot's hint while empty, the file's name and
 * size once filled — so an empty row and a filled one are the same two lines at the same
 * height. Both lead with a tile in one column: a quiet placeholder while empty, the file's
 * page once filled, so the row anchors and nothing shifts when a file lands (owner,
 * 2026-12-03). The same controls at every width, stacked under the name on a phone, an
 * upright tablet and the panel so the name keeps its width.
 *
 * Each card's body does its main thing (owner, 2026-12-03): an empty card, dashed, picks a
 * file anywhere on it; a filled card, edged and lifted off the well, opens its file, with
 * Replace and Remove on a bar of their own so they never compete with opening it.
 *
 * Everything that goes wrong is said on the row (uploading, a failed save with Try
 * again, a refused file, a hard-to-read scan) and Remove asks on the row too: nothing
 * here opens a dialog over the list.
 */

import * as React from "react";
import {
  ChevronRightIcon,
  CircleAlertIcon,
  FileTextIcon,
  Maximize2Icon,
  RefreshCwIcon,
  RotateCwIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { useFilingSettings } from "@/lib/filing/use-filing-settings";
import type { ChecklistItem } from "@/lib/filing/document-checklist";
import { formatBytes } from "@/lib/filing/files";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { DigitalReadout, DigitalSwitch } from "@/components/filing/documents/digital-switch";
import type { SlotProblem } from "@/components/filing/documents/use-document-slots";
import { SlotPicture, ThumbnailWell } from "@/components/filing/upload/thumbnail";
import { useDropTarget, type DroppedFiles } from "@/components/filing/upload/use-drop-target";
import { MAX_UPLOAD_MB } from "@/components/filing/use-file-picker";

/**
 * What the filer may do to a row: everything; nothing but look (locked while signing, or
 * a document scrutiny did not flag).
 */
export type SlotAccess = "edit" | "read";

export type SlotRowProps = {
  item: ChecklistItem;
  access?: SlotAccess;
  problem?: SlotProblem | null;
  confirming?: boolean;
  onChoose: () => void;
  onRetry: () => void;
  onAskRemove: () => void;
  onCancelRemove: () => void;
  onRemove: () => void;
  onDrop: (dropped: DroppedFiles) => void;
  /** Open the file in the viewer. */
  onView?: () => void;
  onDigitalChange?: (digital: boolean) => void;
  /** An "Other document" can be renamed. */
  onRename?: () => void;
  /**
   * The record's label is shown above the row ("Complainant 2: documents"), so the row
   * shows the name without it; the full name stays for assistive tech.
   */
  nameInContext?: boolean;
  className?: string;
};

export function SlotRow({
  item,
  access = "edit",
  problem,
  confirming = false,
  onChoose,
  onRetry,
  onAskRemove,
  onCancelRemove,
  onRemove,
  onDrop,
  onView,
  onDigitalChange,
  onRename,
  nameInContext = false,
  className,
}: SlotRowProps) {
  const t = useTranslations();
  // Asked only where the state switches it on (public configuration).
  const { nativelyDigital } = useFilingSettings();
  const ids = React.useId();
  const nameId = `${ids}-name`;
  const editable = access === "edit";
  const { isOver, dropProps } = useDropTarget({ onFiles: onDrop });
  const backRef = React.useRef<HTMLButtonElement>(null);

  // Asking moves focus to the safe answer; Escape backs out.
  React.useEffect(() => {
    if (confirming) backRef.current?.focus();
  }, [confirming]);

  const file = item.file;
  const filled = !!file;
  const failed = filled && !item.syncing && !!item.syncError;
  /* The row reads its own width, not the window's: under ~42rem (a phone, the panel, a
     crowded tablet) the controls stack under the name so the name keeps its width. */
  const stack = "flex-col items-stretch @2xl:flex-row @2xl:items-center";

  /* Asking to remove is drawn over the row's own footprint, so the list never moves when
     the question appears or goes (owner, 2026-12-03: it was 18px shorter than the row). */
  const askId = `${ids}-ask`;
  const confirmBox =
    confirming && file ? (
      <div
        role="group"
        aria-labelledby={askId}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancelRemove();
        }}
        className={cn(
          "absolute inset-0 flex justify-center gap-3 overflow-hidden rounded-lg bg-destructive-muted py-3 pr-3 pl-4",
          stack,
        )}
      >
        <div className="flex min-w-0 flex-1 flex-col justify-center @max-2xl:flex-none">
          <span id={askId} className="truncate text-body-compact font-medium text-foreground">
            {t("slotRow_removeAsk", { name: item.name })}
          </span>
          <span className="truncate text-body-compact text-muted-foreground">{file.name}</span>
        </div>
        <div className="flex shrink-0 items-center justify-end gap-2">
          <Button
            ref={backRef}
            type="button"
            variant="outline"
            className="max-sm:h-11 max-sm:flex-1"
            onClick={onCancelRemove}
          >
            {t("slotRow_back")}
          </Button>
          <Button
            type="button"
            variant="destructive-solid"
            className="max-sm:h-11 max-sm:flex-1"
            onClick={onRemove}
          >
            {t("slotRow_remove")}
          </Button>
        </div>
      </div>
    ) : null;

  /* ── The line under the name ── */
  let detail: React.ReactNode;
  if (!filled) {
    detail = problem ? (
      <Problem tone="error">
        {problem.kind === "size"
          ? t("slotRow_tooLarge", {
              file: problem.fileName,
              size: problem.size,
              limit: String(MAX_UPLOAD_MB),
            })
          : t("slotRow_wrongType", { file: problem.fileName })}
      </Problem>
    ) : editable ? (
      item.hint ? (
        <span className="text-body-compact text-muted-foreground">{item.hint}</span>
      ) : null
    ) : (
      <span className="text-body-compact text-muted-foreground">{t("slotRow_notAdded")}</span>
    );
  } else {
    detail = (
      <>
        <span className="truncate text-body-compact text-muted-foreground tabular-nums">
          {item.syncing
            ? t("slotRow_fileUploading", { file: file.name })
            : file.size > 0
              ? t("slotRow_fileAndSize", { file: file.name, size: formatBytes(file.size) })
              : file.name}
        </span>
        {failed ? <Problem tone="error">{item.syncError}</Problem> : null}
        {problem ? (
          <Problem tone="error">
            {problem.kind === "size"
              ? t("slotRow_tooLarge", {
                  file: problem.fileName,
                  size: problem.size,
                  limit: String(MAX_UPLOAD_MB),
                })
              : t("slotRow_wrongType", { file: problem.fileName })}
          </Problem>
        ) : null}
        {item.quality === "bad" ? (
          <Problem tone="warning">{t("slotRow_lowResolution")}</Problem>
        ) : null}
      </>
    );
  }

  /* ── The row's controls ── */
  let actions: React.ReactNode = null;
  if (editable && !filled) {
    actions = (
      <Button
        type="button"
        variant="outline"
        onClick={onChoose}
        aria-describedby={nameId}
        className="max-sm:h-11"
      >
        {t("slotRow_addFile")}
      </Button>
    );
  } else if (editable && filled && !item.syncing) {
    /* On the card's own fill a ghost button's hover would vanish, so it steps one further. */
    const quiet = "hover:bg-accent-strong max-sm:h-11";
    actions = (
      <>
        {nativelyDigital && onDigitalChange && !failed ? (
          <DigitalSwitch
            checked={item.digital}
            onChange={onDigitalChange}
            name={item.name}
            className="pr-2"
          />
        ) : null}
        <span className="ml-auto flex items-center gap-1">
          {failed ? (
            <Button type="button" variant="outline" onClick={onRetry} className="max-sm:h-11">
              <RotateCwIcon data-icon="inline-start" aria-hidden />
              {t("slotRow_tryAgain")}
            </Button>
          ) : (
            <>
              {onRename ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={onRename}
                  aria-label={t("slotRow_renameName", { name: item.name })}
                  className={quiet}
                >
                  {t("slotRow_rename")}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                onClick={onChoose}
                aria-label={t("slotRow_replaceName", { name: item.name })}
                className={quiet}
              >
                <RefreshCwIcon data-icon="inline-start" aria-hidden />
                {t("slotRow_replace")}
              </Button>
            </>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onAskRemove}
            aria-label={t("slotRow_removeName", { name: item.name })}
            className={cn(
              "text-muted-foreground hover:bg-destructive-muted hover:text-destructive-ink",
              "max-sm:size-11",
            )}
          >
            <Trash2Icon aria-hidden />
          </Button>
        </span>
      </>
    );
  } else if (!editable && filled && nativelyDigital && item.digital) {
    actions = <DigitalReadout />;
  }

  const name = (
    <span id={nameId} className="text-body-compact font-medium text-foreground">
      {nameInContext && item.shortName !== item.name ? (
        <>
          {item.shortName}
          <span className="sr-only">{item.name.slice(item.shortName.length)}</span>
        </>
      ) : (
        item.name || t("slotRow_otherDocument")
      )}
      {!item.required && !filled && !item.custom ? (
        <span className="font-normal text-muted-foreground"> {t("slotRow_optional")}</span>
      ) : null}
    </span>
  );
  /* An empty slot's Add file: under the name in a narrow card, so it lines up with the
     words instead of spanning the card; at the end of the row in a wide one. */
  const addUnder = editable && !filled;
  const text = (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      {name}
      {detail}
      {addUnder ? <span className="mt-2 flex @2xl:hidden">{actions}</span> : null}
    </span>
  );

  /*
   * A filled row is the way to its file: the picture, the name and the file line are one
   * button (`data-view`), and the card answers its hover as a whole (owner, 2026-12-03:
   * a lone corner icon did not say "open me"). Where the viewer is a step of its own (the
   * panel, a phone) a chevron says so, and the viewer's "‹ Documents" brings you back.
   */
  const viewable = filled && !!onView && !item.syncing;
  const lead = filled ? (
    /* The thumbnail answers its own hover, apart from the card's: the page leans in a
       touch and a small expand mark settles in its corner, over the picture, never a
       dark wash that merges into the card (owner, 2026-12-03). */
    <ThumbnailWell className="relative h-12 w-16 sm:h-12 sm:w-16 @2xl:h-14 @2xl:w-20">
      <span className="block size-full transition-transform duration-200 ease-out group-hover/view:scale-105 motion-reduce:transition-none">
        <SlotPicture file={file} />
      </span>
      {item.syncing ? (
        <span className="absolute inset-0 flex items-center justify-center bg-card/70 text-foreground">
          <Spinner className="size-5" />
        </span>
      ) : viewable ? (
        <span
          aria-hidden
          className="absolute right-1 bottom-1 flex size-5 items-center justify-center rounded-full bg-card/95 text-foreground opacity-0 shadow-raised transition-opacity duration-150 group-hover/view:opacity-100 group-focus-visible/view:opacity-100 motion-reduce:transition-none pointer-coarse:opacity-100"
        >
          <Maximize2Icon className="size-3" />
        </span>
      ) : null}
    </ThumbnailWell>
  ) : (
    <span
      aria-hidden
      className={cn(
        "flex h-12 w-16 shrink-0 items-center justify-center rounded-md bg-surface-sunken text-muted-foreground transition-colors duration-150 @2xl:h-14 @2xl:w-20",
        editable && "group-hover/slot:bg-accent group-hover/slot:text-foreground",
      )}
    >
      <FileTextIcon className="size-5" />
    </span>
  );

  const head = viewable ? (
    <button
      type="button"
      data-view=""
      onClick={onView}
      className="group/view flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-[inherit] p-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-focus-ring @2xl:gap-4 @2xl:p-3"
    >
      {lead}
      <span className="sr-only">{t("slotRow_view")} </span>
      {text}
      <ChevronRightIcon
        aria-hidden
        className="size-5 shrink-0 text-muted-foreground transition-transform duration-150 group-hover/view:translate-x-0.5 group-hover/view:text-foreground motion-reduce:transition-none @2xl:hidden"
      />
    </button>
  ) : (
    <div className="flex min-w-0 flex-1 items-center gap-3 p-2.5 @2xl:gap-4 @2xl:p-3">
      {lead}
      {text}
    </div>
  );

  return (
    <div className="@container relative">
      <div
        role="group"
        aria-labelledby={nameId}
        // Held in place, unseen and out of reach, while the question sits over it.
        inert={confirmBox ? true : undefined}
        {...(editable && !item.syncing ? dropProps : {})}
        // A required document not in place yet, for the step's count to go to.
        data-missing-slot={item.required && !filled ? "" : undefined}
        // An empty slot's whole card picks a file; its Add file stays the keyboard way.
        onClick={
          editable && !filled
            ? (e) => {
                if (e.target instanceof Element && e.target.closest("button, a, input, label"))
                  return;
                onChoose();
              }
            : undefined
        }
        className={cn(
          // Hover answers at once; a ring (a drop, a slot that has just arrived) comes and goes in 250ms.
          "group/slot flex min-w-0 flex-col rounded-lg border [transition:background-color_150ms_ease-out,border-color_150ms_ease-out,box-shadow_250ms_ease-out] motion-reduce:transition-none @2xl:flex-row @2xl:items-center",
          filled
            ? cn(
                /* Lifted off the panel, so a document reads as an object; hover deepens
                   the edge, not the fill, so the thumbnail keeps its own answer. */
                "border-hairline bg-card shadow-raised",
                viewable && "has-[[data-view]:hover]:border-foreground/15",
              )
            : editable
              ? "cursor-pointer border-dashed border-foreground/20 hover:border-foreground/35 hover:bg-surface-sunken"
              : "border-hairline",
          isOver && "border-solid bg-surface-sunken ring-3 ring-focus-ring duration-0",
          confirmBox && "invisible",
          className,
        )}
      >
        {head}
        {actions ? (
          <div
            className={cn(
              "flex shrink-0 flex-wrap items-center gap-x-2 @2xl:flex-nowrap @2xl:py-0 @2xl:pr-3",
              // An empty slot's Add file sits under its name; a filled card's tools on a bar.
              filled
                ? "border-t border-hairline px-1.5 py-0.5 @2xl:border-t-0"
                : "hidden @2xl:flex",
            )}
          >
            {actions}
          </div>
        ) : null}
      </div>
      {confirmBox}
    </div>
  );
}

/** An advisory or a refusal on the row: an icon and words, never colour alone. */
function Problem({ tone, children }: { tone: "error" | "warning"; children: React.ReactNode }) {
  const Icon = tone === "error" ? CircleAlertIcon : TriangleAlertIcon;
  return (
    <span
      className={cn(
        "flex items-start gap-1.5 text-body-compact",
        tone === "error" ? "text-destructive-ink" : "text-warning-ink",
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="min-w-0">{children}</span>
    </span>
  );
}
