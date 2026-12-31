"use client";

/**
 * The start screen: where a new filing's papers are added before its sections, once
 * (owner and PM, 2026-12-03). The filer adds everything they have and goes on; anything
 * missing is added later in a section's panel or on the Documents step.
 *
 * It is main's upload screen kept, with what made it a second home taken away:
 * - shown only when a filing is created (`NewFiling`); a reopened draft resumes at its
 *   last section, and nothing links back here, so section panels add and replace in place;
 * - main's documents and order, with the Documents step's names, so a paper reads the
 *   same wherever it is met (`startChecklist`);
 * - no count and no gate: Continue works with nothing added.
 *
 * One card per record under main's section headings, with main's card: optional documents
 * folded behind "Add optional documents (n)" (`StartDocumentCard`, `startCards`). This is where records are set
 * up, so "Add another cheque / notice / complainant" adds that record to the form, as
 * its section's own Add does. Nothing has been typed yet, so removing one costs nothing
 * typed; the Documents step later never adds or removes records.
 */

import * as React from "react";
import {
  CameraIcon,
  CreditCardIcon,
  MailIcon,
  PlusIcon,
  UserIcon,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import {
  blankCheque,
  blankComplainant,
  blankDebit,
  blankNotice,
  type CaseRecordKind,
} from "@/lib/filing/blank";
import type { ChecklistItem } from "@/lib/filing/document-checklist";
import { documentsLocked } from "@/lib/filing/sign-readiness";
import { FILINGS_HOME } from "@/lib/filing/steps";
import { startCards, startChecklist, type StartCard } from "@/lib/filing/start-cards";
import { useFiling } from "@/lib/filing/store";
import { useRemoveCaseRecord } from "@/lib/filing/use-remove-case-record";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/filing/confirm-dialog";
import { NamingRow, type Naming } from "@/components/filing/documents/naming-row";
import { SlotRow } from "@/components/filing/documents/slot-row";
import { StartDocumentCard } from "@/components/filing/documents/start-document-card";
import { useDocumentSlots } from "@/components/filing/documents/use-document-slots";
import { FilingFooter } from "@/components/filing/filing-footer";
import { FilingPageHeader } from "@/components/filing/filing-page-header";
import { FilingMain } from "@/components/filing/filing-shell";
import { SourcePanel } from "@/components/filing/source-panel";

type RecordKind = "cheque" | "notice" | "complainant";

const ICON: Record<RecordKind, LucideIcon> = {
  cheque: CreditCardIcon,
  notice: MailIcon,
  complainant: UserIcon,
};

const CASE_KIND: Record<RecordKind, CaseRecordKind> = {
  cheque: "cheque",
  notice: "notice",
  complainant: "party",
};

export function StartSection() {
  const t = useTranslations();
  const { draft, update, hrefFor } = useFiling();
  const locked = documentsLocked(draft);
  // A PSS Act draft's first cards are its failed debits, not cheques (brief §8).
  const pss = draft.caseType === "pss25";
  const slots = useDocumentSlots();
  const removeRecord = useRemoveCaseRecord();

  const groups = startChecklist(draft);
  const cards = startCards(groups);
  const all = groups.flatMap((g) => g.items);
  const countOf = (kind: RecordKind) => cards.filter((c) => c.kind === kind).length;

  const [viewing, setViewing] = React.useState<string | null>(null);
  const [naming, setNaming] = React.useState<Naming | null>(null);
  const [removing, setRemoving] = React.useState<{ kind: RecordKind; record: number } | null>(null);
  const access = locked ? "read" : "edit";

  const name = (kind: RecordKind, record: number) => {
    const many = countOf(kind) > 1;
    const n = String(record + 1);
    if (kind === "cheque" && pss)
      return many ? t("startSection_failedDebitN", { n }) : t("startSection_failedDebit");
    if (kind === "cheque")
      return many ? t("startSection_chequeN", { n }) : t("startSection_cheque");
    if (kind === "notice")
      return many ? t("startSection_demandNoticeN", { n }) : t("startSection_demandNotice");
    return many ? t("startSection_complainantN", { n }) : t("startSection_complainant");
  };

  const add = (kind: RecordKind) =>
    update((d) => {
      // The store keeps each record's document group in step (`syncIntakeCounts`).
      if (kind === "cheque" && pss) d.debits.push(blankDebit());
      else if (kind === "cheque") d.cheques.push(blankCheque());
      else if (kind === "notice") d.notices.push(blankNotice());
      else d.complainants.push(blankComplainant());
    });

  const row = (item: ChecklistItem) =>
    naming && naming.id === item.id ? (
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
    ) : (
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
        // The card names the record, so the row drops it ("Cheque", not "Cheque 2").
        nameInContext
      />
    );

  /** A group's "Add other document": its typed name first, then its file. */
  const addOther = (groupId: string) =>
    locked ? null : naming && naming.id === null && naming.group === groupId ? (
      <NamingRow
        naming={naming}
        onChange={(value) => setNaming({ ...naming, value })}
        onCancel={() => setNaming(null)}
        onSave={() => slots.addOther(naming.value, groupId, () => setNaming(null))}
        isNew
        slots={slots}
      />
    ) : (
      <Button
        type="button"
        variant="outline"
        className="self-start max-sm:h-11 max-sm:w-full"
        onClick={() => setNaming({ id: null, group: groupId, value: "" })}
      >
        <PlusIcon data-icon="inline-start" aria-hidden />
        {t("documentsSection_addOtherDocument")}
      </Button>
    );

  const card = (c: StartCard) => {
    if (c.kind === "case") {
      if (!c.items.length && locked) return null;
      return (
        <StartDocumentCard key="case" items={c.items} row={row} footer={addOther(c.groupId)} />
      );
    }
    const title = name(c.kind, c.record);
    return (
      <StartDocumentCard
        key={`${c.kind}-${c.record}`}
        icon={ICON[c.kind]}
        title={title}
        items={c.items}
        row={row}
        footer={c.kind === "complainant" ? addOther(c.groupId) : undefined}
        onRemove={
          !locked && countOf(c.kind) > 1
            ? () => setRemoving({ kind: c.kind, record: c.record })
            : undefined
        }
        removeLabel={t("startSection_removeName", { name: title })}
      />
    );
  };

  /** "Add another …" sits under the last card of its kind. */
  const addAnother = (kind: RecordKind) =>
    locked ? null : (
      <Button
        type="button"
        variant="outline"
        className="self-start max-sm:h-11 max-sm:w-full"
        onClick={() => add(kind)}
      >
        <PlusIcon data-icon="inline-start" aria-hidden />
        {kind === "cheque"
          ? pss
            ? t("startSection_addAnotherFailedDebit")
            : t("startSection_addAnotherCheque")
          : kind === "notice"
            ? t("startSection_addAnotherNotice")
            : t("startSection_addAnotherComplainant")}
      </Button>
    );

  /* main's sections, each under its own heading, in main's order. */
  const sections: { kind: StartCard["kind"]; heading: string }[] = [
    {
      kind: "cheque",
      heading: pss ? t("startSection_theFailedDebits") : t("startSection_theCheques"),
    },
    { kind: "notice", heading: t("startSection_theDemandNotices") },
    { kind: "complainant", heading: t("startSection_theComplainants") },
    { kind: "case", heading: t("startSection_supportingDocuments") },
  ];
  const body = sections.map(({ kind, heading }) => {
    const own = cards.filter((c) => c.kind === kind);
    const shown = own.map(card).filter(Boolean);
    if (!shown.length) return null;
    return (
      <section key={kind} className="flex flex-col gap-4">
        <h2 className="text-caption font-semibold text-muted-foreground">{heading}</h2>
        {shown}
        {kind === "case" ? null : addAnother(kind)}
      </section>
    );
  });

  const removingName = removing ? name(removing.kind, removing.record) : "";

  return (
    <>
      {slots.input}
      {slots.live}
      {/* The Documents step's width, so its rows lay out as they do there. */}
      <FilingMain width="centred" sourceOpen={!!viewing}>
        <div className="flex flex-col gap-4">
          <FilingPageHeader
            eyebrow={t("startSection_beforeYouStart")}
            title={t("startSection_addThePapersYouHave")}
            description={t("startSection_skipAnythingYouDontHave")}
          />
          {/* The one piece of advice, at the moment of choosing files. The row's own
              readability warning still speaks when a photo is actually poor. */}
          <p className="flex items-center gap-2 text-body-compact text-muted-foreground">
            <CameraIcon className="size-4 shrink-0" aria-hidden />
            {t("startSection_photoTip")}
          </p>
        </div>
        <div className="flex flex-col gap-8">{body}</div>
      </FilingMain>

      <FilingFooter
        backHref={FILINGS_HOME}
        backLabel={t("startSection_backToDashboard")}
        continueHref={hrefFor("complainant")}
        continueLabel={t("startSection_continueToFiling")}
      />

      <SourcePanel
        viewer
        items={all.filter((x) => x.file)}
        slots={slots}
        accessOf={() => access}
        activeId={viewing}
        onActiveChange={setViewing}
        open={!!viewing}
        onOpenChange={(open) => {
          if (!open) setViewing(null);
        }}
      />

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={t("startSection_removeNameQuestion", { name: removingName })}
        description={t("startSection_itsDetailsAndDocumentsAre")}
        onConfirm={() => {
          if (removing) removeRecord(CASE_KIND[removing.kind], removing.record);
          setRemoving(null);
        }}
      />
    </>
  );
}
