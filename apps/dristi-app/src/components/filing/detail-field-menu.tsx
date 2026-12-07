"use client";

/**
 * The e-filing fields, grouped by section and searchable — the list a filer inserts from
 * in "Any additional details", and the list Configurations maps a format's variables to.
 */

import * as React from "react";
import { BracketsIcon } from "lucide-react";

import {
  DETAIL_FIELD_GROUPS,
  type DetailField,
  type DetailFieldGroup,
} from "@/lib/filing/detail-fields";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useTranslations } from "next-intl";
import { translateText } from "@/i18n/translate-text";

export function DetailFieldMenu({
  onPick,
  describe,
  label = "detailFieldMenu_insertField",
  noun = "field",
  groups = DETAIL_FIELD_GROUPS,
}: {
  onPick: (field: DetailField) => void;
  /** The fields offered, by section; bulk templates offer every e-filing field (BLK-10c). */
  groups?: DetailFieldGroup[];
  /** A second line under each field — its value in this filing, or its section. */
  describe: (field: DetailField) => string;
  label?: string;
  /** What the list calls an entry, in the search and its empty line ("variable" in bulk). */
  noun?: string;
}) {
  const t = useTranslations();
  const [open, setOpen] = React.useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          // Keep the caret in the text box, so the field lands where it was.
          onMouseDown={(e) => e.preventDefault()}
        >
          {/* Square brackets: what a variable is written in, in every text it goes into. */}
          <BracketsIcon data-icon="inline-start" aria-hidden />
          {translateText(t, label)}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <Command>
          <CommandInput
            placeholder={noun === "field" ? t("detailFieldMenu_searchFields") : `Search ${noun}s`}
          />
          <CommandList className="max-h-80">
            <CommandEmpty>
              {noun === "field"
                ? t("detailFieldMenu_noFieldByThatName")
                : `No ${noun} by that name.`}
            </CommandEmpty>
            {groups.map((group) => (
              <CommandGroup key={group.label} heading={translateText(t, group.label)}>
                {group.fields.map((field) => (
                  <CommandItem
                    key={field.name}
                    value={field.name}
                    onSelect={() => {
                      onPick(field);
                      setOpen(false);
                    }}
                    className="flex-col items-start gap-0.5"
                  >
                    <span className="text-body-compact text-foreground">{field.name}</span>
                    <span className="w-full truncate text-caption text-muted-foreground">
                      {describe(field)}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
