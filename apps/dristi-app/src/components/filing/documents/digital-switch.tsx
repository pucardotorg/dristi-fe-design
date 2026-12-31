"use client";

/**
 * "Natively digital" on a document with a file: the same control on the Documents step's
 * row and in a section panel's file footer, writing the row's one `digital` flag. A
 * Switch, because the change is saved the moment it is made (the DS's rule for a switch
 * over a checkbox). Shown only where the state asks for it (`useFilingSettings`'s
 * `nativelyDigital`); the caller decides.
 */

import * as React from "react";
import { CheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";

/** The switch and its words, one label: the whole line is the target, 44px tall on a phone. */
export function DigitalSwitch({
  checked,
  onChange,
  name,
  className,
}: {
  checked: boolean;
  onChange: (digital: boolean) => void;
  /** The document's full name, for the switch's accessible name. */
  name: string;
  className?: string;
}) {
  const t = useTranslations();
  const id = React.useId();
  return (
    <label
      htmlFor={id}
      className={cn(
        "flex h-10 cursor-pointer items-center gap-2 text-body-compact text-foreground max-sm:h-11",
        className,
      )}
    >
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        aria-label={t("slotRow_nativelyDigitalFor", { name })}
      />
      {t("slotRow_nativelyDigital")}
    </label>
  );
}

/** Read-only (locked while signing): said only when it is on. */
export function DigitalReadout({ className }: { className?: string }) {
  const t = useTranslations();
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 text-body-compact text-muted-foreground",
        className,
      )}
    >
      <CheckIcon className="size-4" aria-hidden />
      {t("slotRow_nativelyDigital")}
    </span>
  );
}
