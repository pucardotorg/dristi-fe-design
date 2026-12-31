"use client";

/**
 * A stored document, opened large — the one preview the upload step and the list of
 * documents share. It shows the file as it actually looks (the image, or page 1 of the
 * PDF); a file type with nothing to show says so rather than pretending to be a preview.
 */

import * as React from "react";
import { FileTextIcon } from "lucide-react";

import { ChromeDialogContent } from "@/components/chrome/app-chrome";
import { StatusLine } from "@/components/feedback";

import { isCaseDocumentRefId, parseCaseDocumentRefId, useFilePreview } from "@/lib/filing/files";
import type { StoredFileRef } from "@/lib/filing/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useTranslations } from "next-intl";

function FilePreview({ file, caseId }: { file: StoredFileRef; caseId?: string | null }) {
  const t = useTranslations();
  const docId = isCaseDocumentRefId(file.id) ? parseCaseDocumentRefId(file.id) : null;
  const source = caseId && docId ? { caseId, caseDocumentId: docId } : null;
  const preview = useFilePreview(file, source);
  if (preview.status === "loading") return <Skeleton className="h-64 w-full rounded-lg" />;
  if (preview.status === "failed") {
    return (
      <StatusLine
        tone="error"
        action={
          <Button type="button" variant="outline" size="sm" onClick={preview.retry}>
            {t("filePreviewDialog_tryAgain")}
          </Button>
        }
      >
        {t("filePreviewDialog_couldNotLoad")}
      </StatusLine>
    );
  }
  if (preview.status === "ready" && preview.imageUrl) {
    return (
      <div className="overflow-hidden rounded-lg bg-surface-sunken">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={preview.imageUrl}
          alt={t("filePreviewDialog_page1OfName", { name: file.name })}
          className="max-h-[60vh] w-full object-contain"
        />
      </div>
    );
  }
  return (
    <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-lg bg-surface-sunken text-muted-foreground">
      <FileTextIcon className="size-8" aria-hidden />
      <p className="text-body-compact break-all">{file.name}</p>
      <p className="text-caption">
        {preview.status === "missing"
          ? t("filePreviewDialog_thisFileIsNoLongerStored")
          : t("filePreviewDialog_noPreviewForThisFileType")}
      </p>
    </div>
  );
}

type FilePreviewDialogProps = {
  /** The file to show; `null` closes the dialog. */
  file: StoredFileRef | null;
  /** What the document is, for the dialog's description. */
  label: string;
  onClose: () => void;
  /** Left out where the file is only being looked at (Preview): no Replace then. */
  onReplace?: () => void;
  /** Offered only where a document may be removed. */
  onDelete?: () => void;
  /** Said under the preview — a readability verdict, for one. */
  children?: React.ReactNode;
  /**
   * The case the draft belongs to. When the draft was hydrated from the backend the file ref
   * is a case-document ref; `caseId` lets the preview fetch it from the backend.
   */
  caseId?: string | null;
};

export function FilePreviewDialog({
  file,
  label,
  onClose,
  onReplace,
  onDelete,
  children,
  caseId,
}: FilePreviewDialogProps) {
  const t = useTranslations();
  return (
    <Dialog
      open={!!file}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <ChromeDialogContent mobileSheet className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 pr-8">
            {file ? <Badge variant="secondary">{file.ext}</Badge> : null}
            <span className="min-w-0 break-all">{file?.name}</span>
          </DialogTitle>
          <DialogDescription className="sr-only">
            {t("filePreviewDialog_previewOfTheFileAddedFor", { label })}
          </DialogDescription>
        </DialogHeader>

        {file ? <FilePreview file={file} caseId={caseId} /> : null}
        {children}

        <DialogFooter className="sm:justify-between">
          {onDelete ? (
            <Button type="button" variant="destructive-ghost" onClick={onDelete}>
              {t("filePreviewDialog_delete")}
            </Button>
          ) : null}
          <div className="flex flex-col-reverse gap-2 sm:ml-auto sm:flex-row">
            {onReplace ? (
              <Button type="button" variant="outline" onClick={onReplace}>
                {t("filePreviewDialog_replaceFile")}
              </Button>
            ) : null}
            <Button type="button" onClick={onClose}>
              {t("filePreviewDialog_done")}
            </Button>
          </div>
        </DialogFooter>
      </ChromeDialogContent>
    </Dialog>
  );
}
