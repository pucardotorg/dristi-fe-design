"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NEW_OTHER, type DocumentSlots } from "@/components/filing/documents/use-document-slots";
import { MAX_UPLOAD_MB } from "@/components/filing/use-file-picker";

/**
 * A name being typed: for a new "Other document" (`id` null, in list group `group`), or to
 * rename one.
 */
export type Naming = { id: string | null; group?: string; value: string };

/** The typed name of an "Other document" comes first, because it prints (DCM-13). */
export function NamingRow({
  naming,
  onChange,
  onCancel,
  onSave,
  isNew,
  slots,
}: {
  naming: Naming;
  onChange: (value: string) => void;
  onCancel: () => void;
  onSave: () => void;
  isNew: boolean;
  slots: DocumentSlots;
}) {
  const t = useTranslations();
  const id = React.useId();
  const inputRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => inputRef.current?.focus(), []);
  const problem = isNew ? slots.problemOf(NEW_OTHER) : null;
  const ready = naming.value.trim().length > 0;
  return (
    <div
      role="group"
      aria-label={isNew ? t("documentsSection_newOtherDocument") : t("documentsSection_rename")}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
      className="flex flex-col gap-3 rounded-lg border border-dashed border-input py-3 pr-3 pl-4 md:flex-row md:items-end"
    >
      <Field className="min-w-0 flex-1 gap-2 md:max-w-md">
        <FieldLabel htmlFor={id} className="text-body-compact">
          {t("documentsSection_documentName")}
        </FieldLabel>
        <Input
          ref={inputRef}
          id={id}
          autoComplete="off"
          value={naming.value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && ready) {
              e.preventDefault();
              onSave();
            }
          }}
        />
        {problem ? (
          <p className="text-body-compact text-destructive-ink">
            {problem.kind === "size"
              ? t("slotRow_tooLarge", {
                  file: problem.fileName,
                  size: problem.size,
                  limit: String(MAX_UPLOAD_MB),
                })
              : t("slotRow_wrongType", { file: problem.fileName })}
          </p>
        ) : null}
      </Field>
      <div className="flex items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          className="max-sm:h-11 max-sm:flex-1"
        >
          {t("documentsSection_cancel")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={!ready}
          onClick={onSave}
          className="max-sm:h-11 max-sm:flex-1"
        >
          {isNew ? t("documentsSection_addFile") : t("documentsSection_save")}
        </Button>
      </div>
    </div>
  );
}
