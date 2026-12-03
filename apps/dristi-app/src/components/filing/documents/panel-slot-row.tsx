"use client";

/**
 * One document in a section's panel, drawn for the panel's narrow column rather than
 * squeezed from the Documents step's wide row (owner, 2026-12-03).
 *
 * Anatomy, one row on one centre line:
 *   12px padding · tile 48×40 · 12px · name over one line of detail · action
 * The tile, the two text lines (20 + 20) and the action are each 40px tall, so nothing in
 * the card floats against anything else; a long name wraps to a second line and the tile
 * and action stay centred on the words. Corners nest: card 14px, tile 6px.
 *
 * - filled: a white card with a hairline and a soft lift. The whole card opens the file;
 *   the chevron is its only mark. Replace and Remove live in the viewer it opens.
 * - empty: a dashed edge, a quiet upload tile, the name, what the slot accepts in one line
 *   (the full words on hover), and Add file as a text button on the same line. The whole
 *   card picks a file and takes a drop. The edge is always darker than anything inside.
 *
 * Nothing turns red for being empty. A card asked for (a new record, the PoA's once there
 * is one, or everything left when the count is pressed) wears a thin focus ring that
 * comes and goes quickly. The Documents step and the start screen keep `SlotRow`.
 */

import * as React from "react";
import { ChevronRightIcon, CircleAlertIcon, TriangleAlertIcon, UploadIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import type { ChecklistItem } from "@/lib/filing/document-checklist";
import { formatBytes } from "@/lib/filing/files";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { SlotAccess } from "@/components/filing/documents/slot-row";
import type { SlotProblem } from "@/components/filing/documents/use-document-slots";
import { SlotPicture } from "@/components/filing/upload/thumbnail";
import { useDropTarget, type DroppedFiles } from "@/components/filing/upload/use-drop-target";
import { MAX_UPLOAD_MB } from "@/components/filing/use-file-picker";

export type PanelSlotRowProps = {
  item: ChecklistItem;
  access: SlotAccess;
  problem?: SlotProblem | null;
  /** Ringed: it has just appeared, or the count asked for it. */
  lit: boolean;
  onChoose: () => void;
  onRetry: () => void;
  onView: () => void;
  onDrop: (dropped: DroppedFiles) => void;
};

/** The one tile slot both states share, so the words start on the same line. */
const TILE =
  "relative flex h-10 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md";

export function PanelSlotRow({
  item,
  access,
  problem,
  lit,
  onChoose,
  onRetry,
  onView,
  onDrop,
}: PanelSlotRowProps) {
  const t = useTranslations();
  const editable = access === "edit";
  const file = item.file;
  const failed = !!file && !item.syncing && !!item.syncError;
  const { isOver, dropProps } = useDropTarget({ onFiles: onDrop });

  const refused = problem
    ? problem.kind === "size"
      ? t("slotRow_tooLarge", {
          file: problem.fileName,
          size: problem.size,
          limit: String(MAX_UPLOAD_MB),
        })
      : t("slotRow_wrongType", { file: problem.fileName })
    : null;

  /* ── The two lines: the name, then one line of detail ── */
  const name = (
    <span className="flex min-w-0 items-baseline gap-1.5 text-body-compact">
      {/* The name is what tells cards apart: it wraps rather than being cut. */}
      <span className="line-clamp-2 font-medium text-foreground">
        {item.shortName || t("slotRow_otherDocument")}
      </span>
      <span className="sr-only">{item.name.slice(item.shortName.length)}</span>
      {!file && !item.required && !item.custom ? (
        <span className="shrink-0 text-muted-foreground">{t("slotRow_optional")}</span>
      ) : null}
    </span>
  );
  const trouble = refused ?? (failed ? item.syncError : null);
  const detailText = file
    ? item.syncing
      ? t("slotRow_fileUploading", { file: file.name })
      : file.size > 0
        ? t("slotRow_fileAndSize", { file: file.name, size: formatBytes(file.size) })
        : file.name
    : editable
      ? item.hint
      : t("slotRow_notAdded");
  const detail = trouble ? (
    <Line tone="error" text={trouble} />
  ) : file && item.quality === "bad" ? (
    <Line tone="warning" text={t("slotRow_lowResolution")} />
  ) : detailText ? (
    <span
      title={detailText}
      className="truncate text-body-compact text-muted-foreground tabular-nums"
    >
      {detailText}
    </span>
  ) : null;
  const words = (
    <span className="flex min-w-0 flex-1 flex-col">
      {name}
      {detail}
    </span>
  );

  const card = cn(
    "group/card flex min-w-0 items-center gap-3 rounded-xl border p-3 transition-[background-color,border-color,box-shadow] duration-150 ease-out motion-reduce:transition-none",
    isOver && "ring-2 ring-focus-ring",
    lit && "ring-2 ring-focus-ring [transition-duration:250ms]",
  );

  /* ── Filled: the card opens the file ── */
  if (file) {
    const viewable = !item.syncing;
    return (
      <div
        {...(editable && !item.syncing ? dropProps : {})}
        className={cn(
          card,
          "relative border-hairline bg-card shadow-raised",
          viewable && "hover:border-foreground/20",
        )}
      >
        <span className={cn(TILE, "border border-hairline bg-card")}>
          <SlotPicture file={file} />
          {item.syncing ? (
            <span className="absolute inset-0 flex items-center justify-center bg-card/70">
              <Spinner className="size-4" />
            </span>
          ) : null}
        </span>
        {words}
        {failed && editable ? (
          <Button
            type="button"
            variant="ghost"
            onClick={onRetry}
            className="relative z-10 -my-1 shrink-0 text-body-compact text-primary hover:text-primary max-sm:h-11"
          >
            {t("slotRow_tryAgain")}
          </Button>
        ) : viewable ? (
          <ChevronRightIcon
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover/card:translate-x-0.5 group-hover/card:text-foreground motion-reduce:transition-none"
          />
        ) : null}
        {/* The card's one control, stretched over it, so the words stay plain text. */}
        {viewable ? (
          <button
            type="button"
            data-view=""
            onClick={onView}
            aria-label={t("panelSlot_viewName", { name: item.name })}
            className="absolute inset-0 cursor-pointer rounded-[inherit] outline-none focus-visible:ring-3 focus-visible:ring-focus-ring"
          />
        ) : null}
      </div>
    );
  }

  /* ── Empty and locked: a plain line ── */
  if (!editable) {
    return (
      <div className={cn(card, "border-hairline")}>
        <span aria-hidden className={cn(TILE, "bg-surface-sunken")} />
        {words}
      </div>
    );
  }

  /* ── Empty: the card picks a file ── */
  return (
    <div
      {...dropProps}
      data-missing-slot={item.required ? "" : undefined}
      onClick={(e) => {
        // The whole card picks a file; Add file stays the keyboard way.
        if (e.target instanceof Element && e.target.closest("button")) return;
        onChoose();
      }}
      className={cn(
        card,
        "cursor-pointer border-dashed border-foreground/25 hover:border-foreground/40 hover:bg-surface-sunken/60",
      )}
    >
      <span
        aria-hidden
        className={cn(
          TILE,
          "bg-surface-sunken text-muted-foreground transition-colors duration-150 group-hover/card:text-foreground",
        )}
      >
        <UploadIcon className="size-4" />
      </span>
      {words}
      <Button
        type="button"
        variant="ghost"
        onClick={onChoose}
        aria-label={t("panelSlot_addName", { name: item.name })}
        className="-my-1 -mr-1 shrink-0 px-3 text-body-compact text-primary hover:bg-primary/5 hover:text-primary max-sm:h-11"
      >
        {t("slotRow_addFile")}
      </Button>
    </div>
  );
}

/** A refusal or an advisory in the detail line: an icon and words, never colour alone. */
function Line({ tone, text }: { tone: "error" | "warning"; text: string }) {
  const Icon = tone === "error" ? CircleAlertIcon : TriangleAlertIcon;
  return (
    <span
      title={text}
      className={cn(
        "flex min-w-0 items-center gap-1 text-body-compact",
        tone === "error" ? "text-destructive-ink" : "text-warning-ink",
      )}
    >
      <Icon aria-hidden className="size-4 shrink-0" />
      <span className="truncate">{text}</span>
    </span>
  );
}
