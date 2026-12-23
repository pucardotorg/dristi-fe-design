"use client";

/**
 * The controls of the order items that give or change exhibit and witness numbers (the
 * catalogue's #28 to #31), and what each item says about itself in the order's list. No
 * number shows for a document until the order is triggered (evidence-marking `EVM-03`).
 */

import * as React from "react";
import { useTranslations } from "next-intl";

import { ArrangeDocuments } from "@/components/cases/arrange-documents";
import { useCourt } from "@/components/court/court-provider";
import { Identifier } from "@/components/chrome/identifier";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ExhibitSeries } from "@/lib/cases/case-file-format";
import type { ItemBlock } from "@/lib/employee/order-composer";
import {
  documentIds,
  documentsToMark,
  documentsValue,
  exhibitSeriesFor,
  markedDocuments,
  numberChanges,
  partyOptions,
  witnessSeriesFor,
  type NumberingContext,
} from "@/lib/employee/order-numbering";
import type { OrderField, OrderFieldKind } from "@/lib/employee/order-templates";
import type { CaseFileCategory } from "@/lib/cases/types";

const KINDS: ReadonlySet<OrderFieldKind> = new Set([
  "documents",
  "exhibit",
  "unnumbered-party",
  "numbered-party",
  "exhibit-sequence",
  "witness-sequence",
  "number-change",
]);

export function isNumberingField(field: OrderField): boolean {
  return KINDS.has(field.kind);
}

/** A witness series by whose witness it is and its mark: "Witness of the complainant (PW)". */
export function useWitnessSeriesLabel(): (sequence: string) => string {
  const t = useTranslations();
  const { court } = useCourt();
  return (sequence) => {
    /* CW is the court's own witness in Kerala and the complainant's in Punjab & Haryana. */
    const complainant = sequence === (court === "punjab-haryana" ? "CW" : "PW");
    const key = complainant
      ? "orderNumbering_witnessOfComplainant"
      : sequence === "DW"
        ? "orderNumbering_witnessOfAccused"
        : sequence === "CW"
          ? "orderNumbering_courtWitness"
          : "orderNumbering_witness";
    return `${t(key)} (${sequence})`;
  };
}

/** An exhibit series by its name and mark: "Exhibits of the complainant (Ext.P)". */
export function useExhibitSeriesLabel(): (series: ExhibitSeries) => string {
  const t = useTranslations();
  return (series) =>
    series.witness ? t(series.key, { witness: series.witness }) : `${t(series.key)} (${series.id})`;
}

const CATEGORY = {
  "original-filing": "casesCaseFile_originalFilingDocuments",
  affidavits: "casesCaseFile_affidavits",
  applications: "casesCaseFile_applications",
  "recorded-statements": "casesCaseFile_recordedStatements",
  "other-documents": "casesCaseFile_otherDocuments",
} as const;

function categoryKey(category: CaseFileCategory) {
  return category in CATEGORY
    ? /* Checked just above: the map holds every category that can be marked. */
      CATEGORY[category as keyof typeof CATEGORY]
    : CATEGORY["other-documents"];
}

export function NumberingField({
  field,
  block,
  context,
  labelId,
  disabled,
  onChange,
}: {
  field: OrderField;
  block: ItemBlock;
  context: NumberingContext;
  labelId: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const t = useTranslations();
  const seriesLabel = useExhibitSeriesLabel();
  const witnessSeriesLabel = useWitnessSeriesLabel();
  const value = block.values[field.key] ?? "";

  if (field.kind === "documents") {
    return (
      <DocumentsField
        block={block}
        value={value}
        context={context}
        labelId={labelId}
        disabled={disabled}
        onChange={onChange}
      />
    );
  }

  if (field.kind === "number-change") {
    const changes = numberChanges(
      context,
      block.type,
      block.values.document || block.values.party || undefined,
    );
    return (
      <SegmentedControl
        type="single"
        aria-labelledby={labelId}
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          if (next) onChange(next);
        }}
        className="w-full"
      >
        {changes.map((change) => (
          <SegmentedControlItem key={change} value={change} className="flex-1">
            {t(change === "unmark" ? "orderNumbering_unmark" : "orderNumbering_renumber")}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    );
  }

  const options: { value: string; label: string; number?: string; blocked?: string }[] =
    field.kind === "exhibit"
      ? markedDocuments(context, block.id).map((document) => ({
          value: document.id,
          label: document.name,
          number: document.number,
          blocked: document.held ? t("orderNumbering_inAnotherOrder") : undefined,
        }))
      : field.kind === "exhibit-sequence"
        ? exhibitSeriesFor(context, block.values.document).map((series) => ({
            value: series.id,
            label: seriesLabel(series),
          }))
        : field.kind === "witness-sequence"
          ? witnessSeriesFor(
              context,
              block.type === "change-witness" ? block.values.party : undefined,
            ).map((sequence) => ({ value: sequence, label: witnessSeriesLabel(sequence) }))
          : partyOptions(context, field.kind === "numbered-party", block.id).map((party) => ({
              value: party.id,
              label: `${party.name} · ${party.role}`,
              number: party.number,
              blocked:
                party.blocked === "held"
                  ? t("orderNumbering_inAnotherOrder")
                  : party.blocked === "exhibits"
                    ? t("orderNumbering_hasExhibits")
                    : undefined,
            }));
  const chosen = options.find((option) => option.value === value);

  return (
    <Select value={value} disabled={disabled} onValueChange={onChange}>
      <SelectTrigger aria-labelledby={labelId} className="w-full min-w-0">
        <SelectValue placeholder={t("orderItemFields_chooseOne")}>
          {chosen ? (
            <span className="truncate">
              {chosen.number ? `${chosen.number} · ${chosen.label}` : chosen.label}
            </span>
          ) : null}
        </SelectValue>
      </SelectTrigger>
      <SelectContent position="popper">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value} disabled={Boolean(option.blocked)}>
            {[option.number, option.label, option.blocked].filter(Boolean).join(" · ")}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The documents chosen, arranged, and the rest of the case's papers to add from. */
function DocumentsField({
  block,
  value,
  context,
  labelId,
  disabled,
  onChange,
}: {
  block: ItemBlock;
  value: string;
  context: NumberingContext;
  labelId: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const t = useTranslations();
  const ids = documentIds(value);
  const byId = new Map(context.documents.map((document) => [document.id, document]));
  const rest = documentsToMark(context, block.id).filter((document) => !ids.includes(document.id));
  const categories = [...new Set(rest.map((document) => document.category))];
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {ids.length > 0 ? (
        <ArrangeDocuments
          labelledBy={labelId}
          documents={ids.map((id) => ({ id, name: byId.get(id)?.name ?? id }))}
          disabled={disabled}
          removable
          onChange={(next) => onChange(documentsValue(next))}
        />
      ) : null}
      {disabled || rest.length === 0 ? null : (
        /* Always empty: each choice joins the list above and the field is ready again. */
        <Select value="" onValueChange={(id) => onChange(documentsValue([...ids, id]))}>
          <SelectTrigger aria-label={t("orderNumbering_addADocument")} className="w-full">
            <SelectValue placeholder={t("orderNumbering_addADocument")} />
          </SelectTrigger>
          <SelectContent position="popper">
            {categories.map((category) => (
              <SelectGroup key={category}>
                <SelectLabel>{t(categoryKey(category))}</SelectLabel>
                {rest
                  .filter((document) => document.category === category)
                  .map((document) => (
                    <SelectItem key={document.id} value={document.id}>
                      {document.name}
                    </SelectItem>
                  ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}

/**
 * What a numbering item is on, under its name: its documents or person and the series,
 * and, once the order is triggered, the number each was given.
 */
export function NumberingItemDetail({
  block,
  context,
}: {
  block: ItemBlock;
  context: NumberingContext;
}) {
  const t = useTranslations();
  const seriesLabel = useExhibitSeriesLabel();
  const witnessSeriesLabel = useWitnessSeriesLabel();
  const names = new Map(
    [...context.documents, ...context.parties].map((subject) => [subject.id, subject.name]),
  );
  const { documents, document, party, sequence, change } = block.values;
  const ids = block.type === "mark-evidence" ? documentIds(documents) : [document || party];
  const results = context.results?.[block.id];
  const now = context.numbering;
  const series = exhibitSeriesFor(context).find((entry) => entry.id === sequence);
  const seriesName = !sequence
    ? null
    : block.type === "mark-witness" || block.type === "change-witness"
      ? witnessSeriesLabel(sequence)
      : series
        ? seriesLabel(series)
        : sequence;
  const act = change === "unmark" ? t("orderNumbering_unmark") : null;
  if (!ids.some(Boolean) && !seriesName) return null;
  return (
    <span className="flex min-w-0 flex-col gap-0.5 text-body-compact text-muted-foreground">
      {results ? null : (act ?? seriesName) ? <span>{act ?? seriesName}</span> : null}
      {ids.filter(Boolean).map((id) => {
        const result = results?.find((entry) => entry.subjectId === id);
        const before =
          result?.was ?? (results ? undefined : (now?.exhibits[id] ?? now?.witnesses[id]));
        const changing = block.type === "change-exhibit" || block.type === "change-witness";
        return (
          <span key={id} className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <span className="min-w-0">{names.get(id) ?? id}</span>
            {result?.number ? (
              <Identifier
                value={result.number}
                label={t("orderNumbering_numberGiven")}
                className="font-medium text-foreground"
                copyable={false}
              />
            ) : null}
            {changing && before ? (
              <span className={result ? "line-through" : undefined}>{before}</span>
            ) : null}
          </span>
        );
      })}
    </span>
  );
}
