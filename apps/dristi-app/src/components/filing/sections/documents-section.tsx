"use client";

/**
 * Documents — step 9, the one screen that owns the filing's documents (owner,
 * 2026-12-03).
 *
 * Slot rows, no table, grouped and ordered as the court's printed list (PRD §16.4 3.2):
 * "Case details" (each cheque and its memo, each notice and its proofs, the proof of
 * debt), then one group per complainant, each group ending in its own other documents
 * and its own "Add other document" (owner, 2026-12-03). The checklist is derived from the
 * case; the step never adds a cheque, a notice or a complainant — those come from their
 * sections. One file per slot, chosen or dropped on that slot. One count, floating above
 * the footer, which goes to the first document still needed; Continue never blocks:
 * Preview lists what is left, and only signing waits for it.
 *
 * Two postures besides editing: locked while the filing is signed (rows read-only,
 * viewing still works), and a scrutiny return, where only the documents the officer
 * flagged are in play and are replaced from the correction queue (`posture.tsx`).
 */

import * as React from "react";
import { LockIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  checklistProgress,
  documentChecklist,
  type ChecklistGroup,
  type ChecklistItem,
} from "@/lib/filing/document-checklist";
import { documentsLocked } from "@/lib/filing/sign-readiness";
import { useFiling } from "@/lib/filing/store";
import { defectState } from "@/lib/tasks/defects";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SlotRow } from "@/components/filing/documents/slot-row";
import {
  NEW_OTHER,
  useDocumentSlots,
  type DocumentSlots,
} from "@/components/filing/documents/use-document-slots";
import { useFieldPolicy } from "@/components/filing/field-policy";
import { CountPill } from "@/components/filing/count-pill";
import { FilingFooter } from "@/components/filing/filing-footer";
import { FilingPageHeader } from "@/components/filing/filing-page-header";
import { FilingMain } from "@/components/filing/filing-shell";
import { FormCard } from "@/components/filing/form-card";
import { useCorrection } from "@/components/filing/posture";
import { SourcePanel } from "@/components/filing/source-panel";
import { MAX_UPLOAD_MB } from "@/components/filing/use-file-picker";

/**
 * A name being typed: for a new "Other document" (`id` null, in list group `group`), or to
 * rename one.
 */
type Naming = { id: string | null; group?: string; value: string };

export function DocumentsSection() {
  const t = useTranslations();
  const { draft, hrefFor } = useFiling();
  const correction = useCorrection();
  const locked = documentsLocked(draft);

  // A host may show only some of the list's groups (bulk filing: the complainants').
  const showGroup = useFieldPolicy()?.documentGroups;
  const slots = useDocumentSlots();
  const groups = documentChecklist(draft).filter((g) => !showGroup || showGroup(g.id));
  const { done, total } = checklistProgress(
    showGroup ? { documents: draft.documents.filter((g) => showGroup(g.id)) } : draft,
  );

  const [viewing, setViewing] = React.useState<string | null>(null);
  const [naming, setNaming] = React.useState<Naming | null>(null);
  const all = groups.flatMap((g) => g.items);

  const title = (g: ChecklistGroup) =>
    g.kind === "case"
      ? t("documentsSection_caseDetails")
      : t("documentsSection_complainantDocuments", { n: String((g.record ?? 0) + 1) });

  /** In a scrutiny round, the defect on a document, if the officer flagged it. */
  const defectOf = (item: ChecklistItem) =>
    correction && item.target.kind === "slot"
      ? correction.defectForSlot(correction.step, item.target.key)
      : null;

  /** `inContext`: the group's title names the record, so the row drops it from the name. */
  const row = (item: ChecklistItem, inContext: boolean) => {
    if (naming && naming.id === item.id) {
      return (
        <NamingRow
          key={item.id}
          naming={naming}
          onChange={(value) => setNaming({ ...naming, value })}
          onCancel={() => setNaming(null)}
          onSave={() => {
            slots.rename(item, naming.value);
            setNaming(null);
          }}
          isNew={false}
          slots={slots}
        />
      );
    }
    const defect = defectOf(item);
    const access = locked || correction ? "read" : "edit";
    const slotRow = (
      <SlotRow
        key={item.id}
        item={item}
        access={access}
        problem={slots.problemOf(item.id)}
        confirming={slots.confirming === item.id}
        onChoose={() => slots.choose(item)}
        onRetry={() => slots.retry(item)}
        onAskRemove={() => slots.setConfirming(item.id)}
        onCancelRemove={() => slots.setConfirming(null)}
        onRemove={() => {
          if (viewing === item.id) setViewing(null);
          slots.remove(item);
        }}
        onDrop={(dropped) => slots.drop(item, dropped)}
        onView={() => setViewing(item.id)}
        onDigitalChange={item.rowId ? (v) => slots.setDigital(item, v) : undefined}
        onRename={item.custom ? () => setNaming({ id: item.id, value: item.name }) : undefined}
        nameInContext={inContext}
      />
    );
    if (!correction) return slotRow;
    if (defect) {
      return (
        <FlaggedSlot key={item.id} item={item} defectN={defect.n} slots={slots}>
          {slotRow}
        </FlaggedSlot>
      );
    }
    /* Untouched by scrutiny: off the screen unless "show full filing" brings it back, and
       then visibly out of play. */
    if (!correction.showAll) return null;
    return (
      <div key={item.id} inert className="opacity-45">
        {slotRow}
      </div>
    );
  };

  const canAddOther = !locked && !correction;

  return (
    <>
      {slots.input}
      {slots.live}
      <FilingMain sourceOpen={!!viewing}>
        <div className="flex flex-col gap-2">
          <FilingPageHeader title={t("documentsSection_documents")} />
          {/* Without it, rows with no controls would read as broken. */}
          {locked ? (
            <p className="flex items-center gap-2 text-body-compact text-muted-foreground">
              <LockIcon className="size-4 shrink-0" aria-hidden />
              {t("documentsSection_lockedWhileSigning")}
            </p>
          ) : null}
        </div>

        {groups.map((g) => {
          const items = g.items.map((x) => row(x, g.kind === "complainant")).filter(Boolean);
          const adding = canAddOther;
          if (!items.length && !adding) return null;
          return (
            <FormCard key={g.id} title={title(g)} contentClassName="gap-3">
              {items}
              {adding ? (
                naming && naming.id === null && naming.group === g.id ? (
                  <NamingRow
                    naming={naming}
                    onChange={(value) => setNaming({ ...naming, value })}
                    onCancel={() => setNaming(null)}
                    // The row stays until a file is taken, so a refusal is said on it.
                    onSave={() => slots.addOther(naming.value, g.id, () => setNaming(null))}
                    isNew
                    slots={slots}
                  />
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    className="self-start max-sm:h-11 max-sm:w-full"
                    onClick={() => setNaming({ id: null, group: g.id, value: "" })}
                  >
                    <PlusIcon data-icon="inline-start" aria-hidden />
                    {t("documentsSection_addOtherDocument")}
                  </Button>
                )
              ) : null}
            </FormCard>
          );
        })}
      </FilingMain>

      <FilingFooter
        backHref={hrefFor("witnesses")}
        continueHref={hrefFor("affidavit")}
        // The one count, one convention: required documents in place, of those required.
        pill={
          total > 0 && done < total ? (
            <CountPill onClick={goToFirstMissingSlot}>
              {t.rich("documentsSection_doneOfTotalRequired", {
                done: String(done),
                total: String(total),
                // The pill is one weight: the number is not set apart.
                strong: (chunks) => chunks,
              })}
            </CountPill>
          ) : undefined
        }
      />

      {/* The thumbnail opens the section panel's viewer beside the list: the same
          Replace and Remove, not a second list. */}
      <SourcePanel
        viewer
        items={all.filter((x) => x.file)}
        slots={slots}
        accessOf={() => (locked || correction ? "read" : "edit")}
        activeId={viewing}
        onActiveChange={setViewing}
        open={!!viewing}
        onOpenChange={(open) => {
          if (!open) setViewing(null);
        }}
      />
    </>
  );
}

/**
 * A flagged document in a scrutiny round: a rule down its left, and the queue's Replace
 * reaches this slot's picker (`registerReplace`), so the replacement is made where the
 * officer's note is.
 */
function FlaggedSlot({
  item,
  defectN,
  slots,
  children,
}: {
  item: ChecklistItem;
  defectN: number;
  slots: DocumentSlots;
  children: React.ReactNode;
}) {
  const correction = useCorrection();
  const register = correction?.registerReplace;
  const key = item.target.kind === "slot" ? item.target.key : null;
  const choose = React.useCallback(() => slots.choose(item), [slots, item]);
  React.useEffect(() => {
    if (!register || !key) return;
    return register(key, choose);
  }, [register, key, choose]);

  const defect = key ? correction?.defectForSlot(correction.step, key) : null;
  const resolved = !!defect && defectState(defect, correction?.valueOf(defect)) === "resolved";
  const active = correction?.activeDefect === defectN;
  return (
    <div
      id={`defect-${defectN}`}
      data-defect-group
      data-defect={defectN}
      className={cn(
        "scroll-mt-6 border-l-2 pl-3 transition-colors",
        resolved ? "border-l-success-ink" : active ? "border-l-primary" : "border-l-border",
      )}
    >
      {children}
    </div>
  );
}

/** The typed name of an "Other document" comes first, because it prints (DCM-13). */
function NamingRow({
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

/** The first required document still needed, in the middle of the screen, its Add file focused. */
function goToFirstMissingSlot() {
  const row = document.querySelector<HTMLElement>("[data-missing-slot]");
  if (!row) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  row.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
  row.querySelector<HTMLElement>("button:not([disabled])")?.focus({ preventScroll: true });
}
