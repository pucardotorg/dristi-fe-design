"use client";

/**
 * One card on the start screen: a cheque, a notice, a complainant, or the supporting
 * documents. It keeps what main's upload card did (owner, 2026-12-03: "don't change the
 * behaviour"): an icon and title, Remove in the header, and the optional documents folded
 * behind "Add optional documents (n)", so a first screen is a handful of slots rather than
 * a column of empty boxes. A card whose optional slot already holds a file opens itself, so
 * nothing is hidden; once the filer opens or closes it, their choice wins.
 *
 * One change from main: a card is not a drop target for several files. Each slot takes one
 * file, dropped on that slot (e-filing v1, no bulk upload).
 */

import * as React from "react";
import { ChevronDownIcon, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import type { ChecklistItem } from "@/lib/filing/document-checklist";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

export type StartDocumentCardProps = {
  /** The card's anchor and title; a card without one (the supporting documents) has none. */
  icon?: LucideIcon;
  title?: string;
  items: ChecklistItem[];
  row: (item: ChecklistItem) => React.ReactNode;
  /** Rendered after the optional rows, e.g. "Add other document". */
  footer?: React.ReactNode;
  onRemove?: () => void;
  removeLabel?: string;
};

export function StartDocumentCard({
  icon: Icon,
  title,
  items,
  row,
  footer,
  onRemove,
  removeLabel,
}: StartDocumentCardProps) {
  const t = useTranslations();
  const headingId = React.useId();

  const required = items.filter((x) => x.required);
  const optional = items.filter((x) => !x.required);
  /* A card of optional rows only is already an optional group: folding it would leave a
     card holding one button. */
  const fold = required.length > 0 && optional.length > 0;

  const [userOpen, setUserOpen] = React.useState<boolean | null>(null);
  const optionalHasFile = optional.some((x) => x.file);
  const open = userOpen ?? optionalHasFile;

  const label = open
    ? t("startSection_hideOptionalDocuments")
    : optionalHasFile
      ? t("startSection_showOptionalDocumentsCount", { count: String(optional.length) })
      : t("startSection_addOptionalDocumentsCount", { count: String(optional.length) });

  return (
    <Card
      variant="raised"
      role="group"
      aria-labelledby={title ? headingId : undefined}
      className="gap-6"
    >
      {title ? (
        <CardHeader className="items-center">
          <CardTitle className="text-body font-semibold">
            <h3 id={headingId} className="flex items-center gap-3">
              {Icon ? (
                <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-surface-sunken text-muted-foreground">
                  <Icon className="size-5" aria-hidden />
                </span>
              ) : null}
              {title}
            </h3>
          </CardTitle>
          {onRemove ? (
            <CardAction className="row-span-1 self-center">
              <Button
                type="button"
                variant="ghost"
                onClick={onRemove}
                aria-label={removeLabel}
                className="text-muted-foreground hover:text-destructive max-sm:h-11"
              >
                {t("startSection_remove")}
              </Button>
            </CardAction>
          ) : null}
        </CardHeader>
      ) : null}

      <CardContent className="flex flex-col gap-3">
        {(fold ? required : items).map(row)}
        {fold ? null : footer}

        {fold ? (
          <Collapsible open={open} onOpenChange={setUserOpen} className="flex flex-col gap-3">
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                className="group/disclosure w-fit text-muted-foreground tabular-nums hover:text-foreground max-sm:h-11"
              >
                <ChevronDownIcon
                  data-icon="inline-start"
                  aria-hidden
                  className="transition-transform group-data-[state=open]/disclosure:rotate-180 motion-reduce:transition-none"
                />
                {label}
              </Button>
            </CollapsibleTrigger>
            {/* Radix hides closed content with `hidden`; a display utility on the content
                itself would beat it, so the layout lives on an inner wrapper. */}
            <CollapsibleContent>
              <div className="flex flex-col gap-3">
                {optional.map(row)}
                {footer}
              </div>
            </CollapsibleContent>
          </Collapsible>
        ) : null}
      </CardContent>
    </Card>
  );
}
