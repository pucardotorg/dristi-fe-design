"use client";

/**
 * One document slot: the Documents step's row, and a section panel's row.
 *
 * The name, then one line under it — the slot's hint while empty, the file's name and
 * size once filled — so an empty row and a filled one are the same two lines at the same
 * height. Empty rows read by their dashed edge and carry no placeholder tile; a filled
 * row shows its page as the way to view it. The same controls at every width, stacked
 * under the name on a phone and an upright tablet so the name keeps its width.
 *
 * Everything that goes wrong is said on the row (uploading, a failed save with Try
 * again, a refused file, a hard-to-read scan) and Remove asks on the row too: nothing
 * here opens a dialog over the list.
 */

import * as React from "react";
import { CircleAlertIcon, RotateCwIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { NATIVELY_DIGITAL } from "@/lib/filing/config";
import type { ChecklistItem } from "@/lib/filing/document-checklist";
import { formatBytes } from "@/lib/filing/files";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { DigitalReadout, DigitalSwitch } from "@/components/filing/documents/digital-switch";
import type { SlotProblem } from "@/components/filing/documents/use-document-slots";
import { SlotThumbnail, ThumbnailWell } from "@/components/filing/upload/thumbnail";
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
   * Lead with the number the row will carry in the court's printed list (the Documents
   * step). The column is kept on an empty row too, which has no number, so names align.
   */
  numbered?: boolean;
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
  numbered = false,
  nameInContext = false,
  className,
}: SlotRowProps) {
  const t = useTranslations();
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

  if (confirming && file) {
    return (
      <div className="@container">
        <div
          role="group"
          aria-labelledby={nameId}
          onKeyDown={(e) => {
            if (e.key === "Escape") onCancelRemove();
          }}
          className={cn(
            "flex gap-3 rounded-lg bg-destructive-muted py-3 pr-3 pl-4",
            stack,
            className,
          )}
        >
          <div className="flex min-w-0 flex-1 flex-col">
            <span
              id={nameId}
              className="text-body-compact font-medium text-destructive-muted-foreground"
            >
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
      </div>
    );
  }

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
        className="max-sm:h-11 @max-2xl:w-full"
      >
        {t("slotRow_addFile")}
      </Button>
    );
  } else if (editable && filled && !item.syncing) {
    actions = (
      <>
        {NATIVELY_DIGITAL && onDigitalChange && !failed ? (
          <DigitalSwitch
            checked={item.digital}
            onChange={onDigitalChange}
            name={item.name}
            className="pr-2"
          />
        ) : null}
        <span className="flex items-center gap-1 @max-2xl:ml-auto">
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
                  className="max-sm:h-11"
                >
                  {t("slotRow_rename")}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                onClick={onChoose}
                aria-label={t("slotRow_replaceName", { name: item.name })}
                className="max-sm:h-11"
              >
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
            className="text-muted-foreground hover:text-destructive max-sm:size-11"
          >
            <Trash2Icon aria-hidden />
          </Button>
        </span>
      </>
    );
  } else if (!editable && filled && NATIVELY_DIGITAL && item.digital) {
    actions = <DigitalReadout />;
  }

  return (
    <div className="@container">
      <div
        role="group"
        aria-labelledby={nameId}
        {...(editable && !item.syncing ? dropProps : {})}
        className={cn(
          "flex min-w-0 gap-3 rounded-lg py-3 pr-3 pl-4 transition-shadow @2xl:gap-4",
          stack,
          filled
            ? editable
              ? "bg-surface-sunken"
              : "border border-hairline"
            : editable
              ? "border border-dashed border-input"
              : "border border-hairline",
          isOver && "ring-3 ring-focus-ring",
          className,
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {numbered ? (
            <span className="w-6 shrink-0 text-right text-body-compact text-muted-foreground tabular-nums">
              {item.printNumber !== undefined ? (
                <>
                  <span aria-hidden>{item.printNumber}</span>
                  <span className="sr-only">
                    {t("slotRow_printNumber", { n: String(item.printNumber) })}
                  </span>
                </>
              ) : null}
            </span>
          ) : null}
          {filled ? (
            <ThumbnailWell className="sm:h-12 sm:w-16">
              {item.syncing ? (
                <span className="flex size-full items-center justify-center text-muted-foreground">
                  <Spinner className="size-5" />
                </span>
              ) : (
                <SlotThumbnail
                  file={file}
                  label={item.name}
                  onPreview={onView ?? (() => undefined)}
                />
              )}
            </ThumbnailWell>
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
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
            {detail}
          </div>
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 @2xl:flex-nowrap">
            {actions}
          </div>
        ) : null}
      </div>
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
