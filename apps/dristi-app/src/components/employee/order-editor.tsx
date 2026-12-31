"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileXIcon, PanelRightIcon, PencilLineIcon, Trash2Icon, Undo2Icon } from "lucide-react";

import { Identifier } from "@/components/chrome/identifier";
import {
  RichTextField,
  RichTextValueView,
  type RichTextSuggestion,
  type RichTextValue,
} from "@/components/cases/rich-text-field";
import {
  OrderShortcutsDialog,
  useShortcutSuggestion,
} from "@/components/employee/order-shortcuts-dialog";
import {
  EvidenceView,
  startEvidenceRecord,
  useHearingEvidence,
  type EvidenceContext,
} from "@/components/employee/evidence-view";
import {
  ApplicationsSection,
  AttendanceSection,
  FRAMED_BODY,
  FRAMED_HEAD,
  NextHearingSection,
  type ComposerApplication,
  type ComposerFact,
} from "@/components/employee/order-sections";
import { OrderCasePanel } from "@/components/employee/order-case-panel";
import {
  ApplicationOutcomeDialog,
  type ApplicationOutcomeSubject,
} from "@/components/employee/application-outcome-dialog";
import {
  applicationOutcomeGaps,
  initialApplicationOutcome,
  type ApplicationOutcome,
} from "@/lib/employee/application-outcome";
import { ItemDialog, ItemsCard } from "@/components/employee/order-items";
import { OrderSaveIndicator } from "@/components/employee/order-save-indicator";
import { useCourt } from "@/components/court/court-provider";
import { useOrderSigning } from "@/components/employee/use-order-signing";
import { usePendingOrders } from "@/components/employee/use-pending-orders";
import { PANEL_CLASS } from "@/components/shell/panel";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { appendShortcut } from "@/lib/employee/order-shortcuts";
import { derivedOrderTitle, orderTitle } from "@/lib/employee/order-title";
import { unsignedCount } from "@/lib/employee/hearing-evidence";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Separator } from "@/components/ui/separator";
import type { ListingApplicationDecision } from "@/lib/employee/listing-applications";
import {
  createItemBlock,
  type ComposerContext,
  type ItemBlock,
} from "@/lib/employee/order-composer";
import {
  attendanceRecital,
  EMPTY_ORDER_DRAFT,
  nextListingRecital,
  postingSettled,
  type Appearance,
  type OrderDraft,
  type OrderRecitalLine,
} from "@/lib/employee/order-draft";
import {
  combinationConflict,
  orderTemplate,
  unavailableReason,
  type OrderTemplate,
  type OrderTemplateId,
} from "@/lib/employee/order-templates";
import {
  isNumberingItem,
  numberedDocuments,
  numberingReason,
} from "@/lib/employee/order-numbering";
import { markOrderReady, returnOrderToDraft } from "@/lib/employee/order-signing";
import {
  moveOrderBackToDraft,
  noteOrderDraft,
  noteOrderTextEdited,
  nextDraftOrder,
  pendingOrderHref,
  pendingOrdersHref,
  pendingOrderStage,
  removePendingOrder,
  sendOrderForSigning,
  type PendingOrderMeta,
  type PendingOrderStage,
} from "@/lib/employee/pending-orders";
import { companionLabel, orderTypeLabel, orderTypeOf } from "@/lib/employee/order-type";
import { cn } from "@/lib/utils";
import { ConfirmMark, IrreversibleNote, notify } from "@/components/feedback";
import { useTranslations } from "next-intl";
import { translateText } from "@/i18n/translate-text";

/* ───────────────────────────────── the header ───────────────────────────────── */

/**
 * The order screen's head band, as version D draws it (owner, 2026-10-14: "keep the top
 * panel as it is"): the cause title, the listing's facts, the side panel's switch and the
 * way on.
 */
export function OrderEditorHeader({
  heading,
  facts,
  panelOpen,
  onPanelToggle,
  navAction,
}: {
  heading: string;
  facts: ComposerFact[];
  panelOpen?: boolean;
  /** Absent where the screen has no side panel to put away. */
  onPanelToggle?: () => void;
  navAction?: React.ReactNode;
}) {
  const t = useTranslations();
  return (
    <header
      data-order-head=""
      className="sticky top-14 z-20 flex flex-col gap-3 border-b border-hairline bg-card px-6 py-4 sm:flex-row sm:items-start sm:justify-between md:px-8"
    >
      <div className="flex min-w-0 flex-col gap-2">
        <h1 className="min-w-0 text-title font-semibold text-balance">{heading}</h1>
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-6 gap-y-1">
          {facts.map((fact) => (
            <p key={fact.label} className="flex min-w-0 items-baseline gap-2 text-body-compact">
              <span className="text-muted-foreground">{fact.label}</span>
              {fact.identifier ? (
                <Identifier value={fact.value} label={fact.label.toLowerCase()} />
              ) : (
                <span className="tabular-nums">{fact.value}</span>
              )}
            </p>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {onPanelToggle ? (
          <Button
            type="button"
            variant="outline"
            aria-pressed={panelOpen}
            aria-controls="order-case-file"
            className="w-full shrink-0 aria-pressed:bg-accent-strong sm:w-fit"
            onClick={onPanelToggle}
          >
            <PanelRightIcon data-icon="inline-start" aria-hidden />
            {t("orderEditor_sidePanel")}
          </Button>
        ) : null}
        {navAction}
      </div>
    </header>
  );
}

/**
 * The heights of the sticky head and foot bands, as CSS variables on the root — so the
 * side panel and the editor's toolbar sit level under the head as the page scrolls.
 */
function useBands(rootRef: React.RefObject<HTMLDivElement | null>) {
  const [bands, setBands] = React.useState({ head: 0, foot: 0 });
  React.useEffect(() => {
    const root = rootRef.current;
    const head = root?.querySelector<HTMLElement>("header[data-order-head]");
    const foot = root?.querySelector<HTMLElement>("footer[data-order-foot]");
    if (!head || !foot) return;
    const measure = () =>
      setBands((current) =>
        current.head === head.offsetHeight && current.foot === foot.offsetHeight
          ? current
          : { head: head.offsetHeight, foot: foot.offsetHeight },
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(head);
    observer.observe(foot);
    return () => observer.disconnect();
  }, [rootRef]);
  return {
    "--order-head-bottom": `calc(3.5rem + ${bands.head}px)`,
    "--order-panel-top": `calc(3.5rem + ${bands.head}px + 2rem)`,
    "--order-panel-fill": `calc(100svh - 3.5rem - ${bands.head}px - ${bands.foot}px - 2rem)`,
  } as React.CSSProperties;
}

/* ───────────────────────────────── the paper ────────────────────────────────── */

export type OrderPaperFrame = {
  /** The court, centred at the head of the page. */
  courtLine: string;
  /** Case number, cause title and the day. */
  subLine: string;
  /** Who signs, at the foot of the page. */
  signatory: string;
};

/* The page's own margins, shared by the fixed lines and the typed text so the three read
   as one column of one document. */
const PAGE_X = "px-6 md:px-12";

/**
 * The parts of the order that are entered, not typed (owner, 2026-10-14: "bring the
 * attendance and the next hearing details into the main order"): who appeared opens the
 * page under the court's heading, and when the matter comes back closes it above the
 * signature. While drafting they are the fields themselves; once sent, the lines they
 * print.
 */
export type OrderPaperParts = {
  attendance?: React.ReactNode;
  nextHearing?: React.ReactNode;
};

function PaperHead({
  frame,
  attendance,
}: {
  frame: OrderPaperFrame;
  attendance?: React.ReactNode;
}) {
  return (
    <div className={cn("flex flex-col pt-8 md:pt-12", PAGE_X)}>
      <div className="flex flex-col items-center gap-1 text-center">
        <p className="text-body-compact font-semibold">{frame.courtLine}</p>
        <p className="text-body-compact text-muted-foreground">{frame.subLine}</p>
      </div>
      <Separator className="mt-6 bg-hairline" />
      {attendance ? <div className="pt-6">{attendance}</div> : null}
    </div>
  );
}

function PaperFoot({
  frame,
  status = "orderEditor_notSigned",
  nextHearing,
}: {
  frame: OrderPaperFrame;
  status?: string;
  nextHearing?: React.ReactNode;
}) {
  const t = useTranslations();
  return (
    <div className={cn("flex flex-col gap-6 pt-4 pb-8 md:pb-12", PAGE_X)}>
      {nextHearing ? (
        <div className="flex flex-col gap-6">
          <Separator className="bg-hairline" />
          {nextHearing}
        </div>
      ) : null}
      <p className="text-right text-body-compact">
        {frame.signatory}
        <br />
        <span className="text-muted-foreground">{translateText(t, status)}</span>
      </p>
    </div>
  );
}

/** Lines the order prints from what was entered — "Present: …", "Next hearing: …". */
export function PaperRecital({
  lines,
  label,
  empty,
}: {
  lines: OrderRecitalLine[];
  label: string;
  /** What the page says when nothing has been entered. */
  empty: string;
}) {
  return (
    <div aria-label={label} role="group" className="flex flex-col gap-1">
      {lines.length > 0 ? (
        lines.map((line) => (
          <p key={line.label} className="text-body">
            <span className="font-semibold">{line.label}:</span> {line.value}
          </p>
        ))
      ) : (
        <p className="text-body text-muted-foreground">{empty}</p>
      )}
    </div>
  );
}

/**
 * The read-only parts for a draft: attendance and the next hearing, both only where
 * there was a hearing's roll. An order outside a hearing — on an application, say — sets
 * no next hearing (owner, 2026-10-22).
 */
export function orderPaperRecitals(draft: OrderDraft, appearances?: Appearance[]): OrderPaperParts {
  return {
    attendance: appearances ? (
      <PaperRecital
        label="Attendance"
        lines={attendanceRecital(appearances, draft.marks)}
        empty="Attendance not marked."
      />
    ) : undefined,
    nextHearing: appearances ? (
      <PaperRecital
        label="Next hearing"
        lines={nextListingRecital(draft)}
        empty="Next hearing not set."
      />
    ) : undefined,
  };
}

/** The paper's frame: a lifted card at a document's width. */
const PAPER = cn(
  PANEL_CLASS,
  "mx-auto w-full max-w-4xl rounded-xl border bg-card text-card-foreground",
);

/**
 * The order as one page: the court's heading and the signature block are fixed — shown,
 * never typed into — and everything between them is the order's own rich text (owner,
 * 2026-10-14). The formatting toolbar rides at the top of the page and stays under the
 * head band as a long order scrolls.
 */
export function OrderPaperEditor({
  frame,
  value,
  onChange,
  revision,
  suggestion,
  parts,
}: {
  frame: OrderPaperFrame;
  parts?: OrderPaperParts;
  value: RichTextValue;
  onChange: (value: RichTextValue) => void;
  /** Bumped when the text is replaced from outside, so the editor re-reads it. */
  revision?: number;
  /** The `/` shortcuts (`order-shortcuts.ts`). */
  suggestion?: RichTextSuggestion;
}) {
  const t = useTranslations();
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span id="order-paper-label" className="sr-only">
        {t("orderEditor_orderText")}
      </span>
      <RichTextField
        key={revision}
        value={value}
        onChange={onChange}
        labelId="order-paper-label"
        suggestion={suggestion}
        tables
        header={<PaperHead frame={frame} attendance={parts?.attendance} />}
        footer={<PaperFoot frame={frame} nextHearing={parts?.nextHearing} />}
        className={cn(
          PAPER,
          "border-hairline",
          /* The toolbar holds under the head band while the page scrolls. */
          "[&_[role=toolbar]]:sticky [&_[role=toolbar]]:top-(--order-head-bottom) [&_[role=toolbar]]:z-10 [&_[role=toolbar]]:rounded-t-xl [&_[role=toolbar]]:bg-card [&_[role=toolbar]]:px-3",
          /* The typed text on the page's margins, a paragraph's breath between lines. */
          "[&_[data-slot=input-group-control]]:min-h-[55svh] [&_[data-slot=input-group-control]]:px-6 [&_[data-slot=input-group-control]]:py-6 md:[&_[data-slot=input-group-control]]:px-12 [&_[data-slot=input-group-control]>*+*]:mt-4",
          /* An empty page says where the order goes (owner, 2026-10-16: "it's not
             obvious where they should click and start typing"). Drawn at the first
             line's place, in muted ink, and gone the moment anything is typed. */
          isBlankOrder(value) &&
            "[&_[data-slot=input-group-control]]:relative [&_[data-slot=input-group-control]]:before:pointer-events-none [&_[data-slot=input-group-control]]:before:absolute [&_[data-slot=input-group-control]]:before:inset-x-6 [&_[data-slot=input-group-control]]:before:top-6 md:[&_[data-slot=input-group-control]]:before:inset-x-12 [&_[data-slot=input-group-control]]:before:text-muted-foreground [&_[data-slot=input-group-control]]:before:content-['Click_here_and_type_the_order._Type_/_for_a_shortcut.']",
        )}
      />
    </div>
  );
}

/**
 * Nothing on the page yet. Read from the markup, not `text`: a table whose cells are
 * still empty has no text, but the page is not blank, and the placeholder must not
 * draw over its grid.
 */
function isBlankOrder(value: RichTextValue): boolean {
  if (/<(table|li|hr|img)[\s>]/i.test(value.html)) return false;
  return (
    value.html
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/g, " ")
      .trim() === ""
  );
}

/** The same page, read only — once drafting is finished, and beside the workflow. */
export function OrderPaperView({
  frame,
  value,
  status,
  parts,
  className,
}: {
  frame: OrderPaperFrame;
  parts?: OrderPaperParts;
  value: RichTextValue;
  status?: string;
  className?: string;
}) {
  const t = useTranslations();
  return (
    <article aria-label={t("orderEditor_orderText")} className={cn(PAPER, className)}>
      <PaperHead frame={frame} attendance={parts?.attendance} />
      {value.text.trim() ? (
        <RichTextValueView value={value} className={cn("py-6 text-body [&>*+*]:mt-4", PAGE_X)} />
      ) : (
        <p className={cn("py-6 text-body text-muted-foreground", PAGE_X)}>
          {t("orderEditor_nothingHasBeenTypedInThis")}
        </p>
      )}
      <PaperFoot frame={frame} status={status} nextHearing={parts?.nextHearing} />
    </article>
  );
}

/* ─────────────────────────────── the progress ──────────────────────────────── */

/** What the signature block says under the signatory. */
export function paperStatus(stage: PendingOrderStage): string {
  if (stage === "drafting") return "Not signed";
  if (stage === "awaiting-signature") return "Sent for signing";
  return "Signed";
}

/**
 * Where an order stands, the same for every seat (owner, 2026-10-14: "transparency
 * between both users as to whether the order is signed and whether the workflows are
 * triggered"): its signature, then its workflows.
 */
export function OrderProgress({
  stage,
  workflowComplete,
}: {
  stage: PendingOrderStage;
  workflowComplete: boolean;
}) {
  const t = useTranslations();
  const signed = stage === "workflow-to-fill" || stage === "triggered";
  const triggered = stage === "triggered";
  return (
    <ul
      aria-label={t("orderEditor_whereThisOrderStands")}
      className="flex flex-wrap items-center gap-x-6 gap-y-1 text-body-compact"
    >
      <li className="inline-flex items-center gap-2">
        <span className="text-muted-foreground">{t("orderEditor_signature")}</span>
        <Badge variant={signed ? "success" : "warning"}>
          {signed
            ? t("orderEditor_signed")
            : stage === "drafting"
              ? t("orderEditor_notSent")
              : t("orderEditor_awaiting")}
        </Badge>
      </li>
      <li className="inline-flex items-center gap-2">
        <span className="text-muted-foreground">{t("orderEditor_orderData")}</span>
        <Badge variant={triggered ? "success" : workflowComplete ? "info" : "secondary"}>
          {triggered
            ? t("orderEditor_triggered")
            : workflowComplete
              ? t("orderEditor_complete")
              : t("orderEditor_toFill")}
        </Badge>
      </li>
    </ul>
  );
}

/* ─────────────────────────────── the workflow ──────────────────────────────── */

/**
 * Attendance and the next hearing as fields on the order's page (`OrderPaperParts`).
 * They write to the draft's record, which the page prints once the order is sent.
 */
export function orderPaperFields({
  draft,
  setDraft,
  today,
  appearances,
  onChange,
  disabled = false,
}: {
  draft: OrderDraft;
  setDraft: (update: (current: OrderDraft) => OrderDraft) => void;
  today: string;
  /** A hearing's roll; absent outside a hearing. */
  appearances?: Appearance[];
  /** After any change — the order's content moved. */
  onChange?: () => void;
  disabled?: boolean;
}): OrderPaperParts {
  function update(change: (current: OrderDraft) => OrderDraft) {
    setDraft(change);
    onChange?.();
  }
  return {
    attendance: appearances ? (
      <AttendanceSection
        attendance={{
          appearances,
          marks: draft.marks,
          onMark: (id, mark) =>
            update((current) => ({
              ...current,
              marks: { ...current.marks, [id]: mark },
            })),
          onMarkAllPresent: () =>
            update((current) => ({
              ...current,
              marks: Object.fromEntries(
                appearances.map((appearance) => [
                  appearance.id,
                  current.marks[appearance.id] ?? "present",
                ]),
              ),
            })),
        }}
        disabled={disabled}
      />
    ) : undefined,
    /* Only in a hearing (owner, 2026-10-22). */
    nextHearing: appearances ? (
      <NextHearingSection
        nextHearing={{
          next: draft.next,
          purpose: draft.nextPurpose,
          date: draft.nextDate,
          onChange: (change) =>
            update((current) => ({
              ...current,
              next: change.next ?? current.next,
              nextPurpose: change.purpose !== undefined ? change.purpose : current.nextPurpose,
              nextDate: change.date !== undefined ? change.date : current.nextDate,
            })),
        }}
        today={today}
        disabled={disabled}
      />
    ) : undefined,
  };
}

/**
 * The order data — its items and what was decided on the applications. They write to the
 * draft's record, never into the order's words: the text is the steno's alone.
 */
export function OrderWorkflowFields({
  draft,
  setDraft,
  today,
  applications,
  onOpenApplication,
  context,
  purpose,
  inHearing,
  fixedIds = [],
  disabled = false,
  orderText = "",
  titleLocked = false,
  applicationItem,
  orderKey,
}: {
  /** The order's draft key, which its type defaults from (`order-type.ts`). */
  orderKey: string;
  /** An order on an application: its Application item, first among the items. */
  applicationItem?: ApplicationOutcomeSubject;
  /** The order's typed text, which the A-Diary text starts from when unticked. */
  orderText?: string;
  /** Triggered: the title is fixed (`TIT-05`). */
  titleLocked?: boolean;
  draft: OrderDraft;
  setDraft: (update: (current: OrderDraft) => OrderDraft) => void;
  today: string;
  applications?: ComposerApplication[];
  onOpenApplication?: (id: string) => void;
  /** The matter the catalogue's items are filled against. */
  context: ComposerContext;
  /** The hearing's purpose, for the items likely at it. */
  purpose?: string;
  inHearing: boolean;
  /** Items the act that opened the order loaded and that cannot be removed. */
  fixedIds?: readonly string[];
  disabled?: boolean;
}) {
  const t = useTranslations();
  const [editing, setEditing] = React.useState<{
    block: ItemBlock;
    mode: "add" | "edit";
  } | null>(null);
  const items = draft.blocks.filter((block): block is ItemBlock => block.kind === "item");
  const [outcomeOpen, setOutcomeOpen] = React.useState(false);
  const outcome = applicationItem
    ? withOnboarded(
        draft.applicationOutcome ?? initialApplicationOutcome(),
        applicationItem.onboarded,
      )
    : null;

  function reasonFor(template: OrderTemplate): string | null {
    const numbering = numberingReason(template.id, context.numbering);
    if (numbering) return t(numbering);
    return (
      unavailableReason(template, {
        hearingOngoing: inHearing,
        hearingScheduled: Boolean(context.scheduledHearing),
      }) ??
      combinationConflict(
        template.id,
        items.map((block) => ({
          type: block.type,
          applicationId: block.applicationId,
        })),
      )
    );
  }

  /* Items are the order's workflow, as the catalogue defines them: each carries its own
     fields and what it sets moving once the order is signed. In E they are recorded here
     and never written into the text — the words are the steno's (owner, 2026-10-14). */
  function commit(block: ItemBlock, mode: "add" | "edit") {
    setDraft((current) => ({
      ...current,
      blocks:
        mode === "add"
          ? [...current.blocks, block]
          : current.blocks.map((entry) => (entry.id === block.id ? block : entry)),
    }));
  }

  function choose(type: OrderTemplateId) {
    const block = createItemBlock(type, context);
    const asks = orderTemplate(type).fields.some((field) => !field.derived);
    if (asks) setEditing({ block, mode: "add" });
    else commit(block, "add");
  }

  const aDiarySame = draft.aDiarySame !== false;
  /* The companion text, under the state's own name — none on an order of the state's
     alternative type, whose order text is the entry, nor where the state has none. */
  const { profile } = useCourt();
  const rules = profile.orderTypes;
  const type = orderTypeOf(draft, orderKey, rules);
  const companion = companionLabel(type, rules);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {/* The order's title (`TIT-01`, `TIT-02`): from its items until someone types one,
          editable until the order is triggered. */}
      <Card variant="raised" className="min-w-0 gap-0 p-0">
        <div className={FRAMED_HEAD}>
          <h2 className="text-body-compact font-semibold">
            <label htmlFor="order-title">{t("orderEditor_title")}</label>
          </h2>
          {draft.title?.trim() && !titleLocked ? (
            <Button
              type="button"
              variant="ghost"
              className="-mr-3 text-body-compact"
              onClick={() => setDraft((current) => ({ ...current, title: undefined }))}
            >
              {t("orderEditor_useTheItemsTitle")}
            </Button>
          ) : null}
        </div>
        <div className={cn(FRAMED_BODY, "flex min-w-0 flex-col gap-2")}>
          <Input
            id="order-title"
            value={draft.title ?? ""}
            placeholder={derivedOrderTitle(draft)}
            disabled={titleLocked}
            onChange={(event) => {
              const title = event.target.value;
              setDraft((current) => ({ ...current, title }));
            }}
          />
          <p className="text-caption text-muted-foreground">
            {t("orderEditor_listsOfOrdersShowThisTitle")}
          </p>
        </div>
      </Card>

      <ItemsCard
        items={items}
        context={context}
        purpose={purpose}
        fixedIds={fixedIds}
        disabled={disabled}
        reasonFor={reasonFor}
        onChoose={choose}
        onEdit={(block) => setEditing({ block, mode: "edit" })}
        pinned={
          applicationItem && outcome
            ? {
                label: `Application · ${applicationItem.label}`,
                gaps: applicationOutcomeGaps(outcome, Boolean(applicationItem.workflow)).length,
                onEdit: () => setOutcomeOpen(true),
              }
            : undefined
        }
        onRemove={(block) =>
          setDraft((current) => ({
            ...current,
            blocks: current.blocks.filter((entry) => entry.id !== block.id),
          }))
        }
      />

      {/* Pending applications last, under the items (owner, 2026-10-14). */}
      {applications && applications.length > 0 ? (
        <Card variant="raised" className="min-w-0 gap-0 p-0">
          <ApplicationsSection
            applications={{
              list: applications,
              onDecide: (id, decision) => decideOnly(setDraft, id, decision),
              onOpen: (id) => onOpenApplication?.(id),
            }}
            disabled={disabled}
            framed
          />
        </Card>
      ) : null}

      {/* The companion text, last (§6, `PUB-04`): the order text by default, or its own.
          Kerala's A-Diary text, Gujarat's Roznama, P&H's Summary; none on a Roznama order. */}
      {companion ? (
        <Card variant="raised" className="min-w-0 gap-0 p-0">
          <div className={FRAMED_HEAD}>
            <h2 className="text-body-compact font-semibold">{companion}</h2>
          </div>
          <div className={cn(FRAMED_BODY, "flex min-w-0 flex-col gap-3")}>
            <div className="flex items-start gap-3">
              <Checkbox
                id="order-adiary-same"
                checked={aDiarySame}
                disabled={disabled}
                onCheckedChange={(checked) =>
                  setDraft((current) => ({
                    ...current,
                    aDiarySame: checked === true,
                    /* Unticked for the first time: start from the order's own words. */
                    aDiaryText:
                      checked === true ? current.aDiaryText : (current.aDiaryText ?? orderText),
                  }))
                }
              />
              <label htmlFor="order-adiary-same" className="text-body-compact">
                {t("orderEditor_theCompanionAndOrderTextAre", { companion })}
              </label>
            </div>
            {aDiarySame ? (
              <p className="text-caption text-muted-foreground">
                {t("orderEditor_theCompanionEntryIsTheOrder", { companion })}
              </p>
            ) : (
              <Textarea
                aria-label={companion}
                value={draft.aDiaryText ?? ""}
                disabled={disabled}
                rows={5}
                onChange={(event) => {
                  const aDiaryText = event.target.value;
                  setDraft((current) => ({ ...current, aDiaryText }));
                }}
              />
            )}
          </div>
        </Card>
      ) : null}

      {applicationItem && outcome ? (
        <ApplicationOutcomeDialog
          open={outcomeOpen}
          subject={applicationItem}
          outcome={outcome}
          today={today}
          onOpenChange={setOutcomeOpen}
          onSave={(answers) => {
            setDraft((current) => ({
              ...current,
              applicationOutcome: answers,
            }));
            setOutcomeOpen(false);
          }}
        />
      ) : null}

      <ItemDialog
        editing={editing}
        context={context}
        today={today}
        onChange={(block) => setEditing((current) => (current ? { ...current, block } : current))}
        onClose={() => setEditing(null)}
        description={t(
          editing?.block.type === "mark-evidence" || editing?.block.type === "mark-witness"
            ? "orderEditor_numbersAreGivenOnceSigned"
            : "orderEditor_recordedInThisOrdersDataAnd",
        )}
        onConfirm={() => {
          if (!editing) return;
          commit(editing.block, editing.mode);
          setEditing(null);
        }}
      />
    </div>
  );
}

/**
 * The order's type — Order or the state's alternative (Roznama, Zimni), shown only where
 * the state has one. It opens as the way in set it (`defaultOrderType`) and can be
 * changed until the order is signed (owner, 2026-10-30, proposed).
 */
function OrderTypeControl({
  draft,
  setDraft,
  orderKey,
  locked,
}: {
  draft: OrderDraft;
  setDraft: (update: (current: OrderDraft) => OrderDraft) => void;
  orderKey: string;
  locked: boolean;
}) {
  const t = useTranslations();
  const { profile } = useCourt();
  const rules = profile.orderTypes;
  if (!rules.alternative) return null;
  const type = orderTypeOf(draft, orderKey, rules);
  return (
    <div className="mr-auto flex items-center gap-2">
      <span id="order-type-label" className="text-body-compact text-muted-foreground">
        {t("orderEditor_type")}
      </span>
      <SegmentedControl
        type="single"
        size="compact"
        value={type}
        aria-labelledby="order-type-label"
        disabled={locked}
        onValueChange={(next) => {
          if (next === "regular" || next === "alternative")
            setDraft((current) => ({ ...current, orderType: next }));
        }}
      >
        <SegmentedControlItem value="regular">
          {orderTypeLabel("regular", rules)}
        </SegmentedControlItem>
        <SegmentedControlItem value="alternative">
          {orderTypeLabel("alternative", rules)}
        </SegmentedControlItem>
      </SegmentedControl>
    </div>
  );
}

/** An application already onboarded answers Onboard yes, whatever was stored. */
export function withOnboarded(outcome: ApplicationOutcome, onboarded: boolean): ApplicationOutcome {
  return onboarded ? { ...outcome, onboard: "yes" } : outcome;
}

/** Record an application's decision — the record only; E's words are the steno's. */
export function decideOnly(
  setDraft: (update: (current: OrderDraft) => OrderDraft) => void,
  id: string,
  decision: ListingApplicationDecision | null,
) {
  setDraft((current) => ({
    ...current,
    applications: { ...current.applications, [id]: decision ?? undefined },
  }));
}

/* ─────────────────────────────── version E ─────────────────────────────────── */

type EditorView = "order" | "workflow" | "evidence";

/**
 * Version E of the order screen — the order as one full-page document (owner,
 * 2026-10-14). D's head band and side panel (the case file and its history); between
 * them, the page: a fixed heading and signature block with the order's rich text in
 * between. Attendance opens the page and the next hearing closes it, entered as fields
 * rather than typed. A switch above the page turns it to the order's workflow — its
 * items and the applications.
 *
 * Drafting ends with **Send for signing**: the order goes to the magistrate in Pending
 * orders (`pending-orders.ts`). Its workflow can be filled here at any time, and is
 * triggered from Pending orders once the order is signed.
 */
export function OrderEditorComposer({
  queue,
  heading,
  facts,
  navAction,
  frame,
  today,
  draft,
  setDraft,
  appearances,
  applications,
  onOpenApplication,
  applicationDialog,
  historyContent,
  dataFlagsContent,
  context,
  purpose,
  fixedIds,
  applicationItem,
  evidence,
  startOnData = false,
}: {
  /** Open on the order data: what the way in put there is the first thing to see. */
  startOnData?: boolean;
  /** An order on an application: its Application item in the order data. */
  applicationItem?: ApplicationOutcomeSubject;
  /** The matter, for the catalogue's items in the workflow. */
  context: ComposerContext;
  purpose?: string;
  fixedIds?: readonly string[];
  /** What the steno's queue lists this order as, less where it is typed. */
  queue: Omit<PendingOrderMeta, "orderHref">;
  heading: string;
  facts: ComposerFact[];
  navAction: React.ReactNode;
  frame: OrderPaperFrame;
  today: string;
  draft: OrderDraft;
  setDraft: (update: (current: OrderDraft) => OrderDraft) => void;
  appearances?: Appearance[];
  applications?: ComposerApplication[];
  onOpenApplication?: (id: string) => void;
  applicationDialog?: (
    decide: (id: string, decision: ListingApplicationDecision | null) => void,
  ) => React.ReactNode;
  /** The Case history tab (ORD-15) — the case's history with its orders. */
  historyContent?: React.ReactNode;
  /** The Data flags tab (ORD-15) — the listing's attendance history. */
  dataFlagsContent?: React.ReactNode;
  /** Only on a hearing: what the Recorded statements view records against. */
  evidence?: EvidenceContext;
}) {
  const t = useTranslations();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const bands = useBands(rootRef);
  const [panelOpen, setPanelOpen] = React.useState(true);
  const [view, setView] = React.useState<EditorView>(startOnData ? "workflow" : "order");
  /* The saved draft arrives only after the page's first render on a reload, so the answer can
     turn yes then: it is taken once, and the reader's own choice of view stands after. */
  const [startTaken, setStartTaken] = React.useState(startOnData);
  if (startOnData && !startTaken) {
    setStartTaken(true);
    setView("workflow");
  }
  const [askOpen, setAskOpen] = React.useState(false);
  const [askDiscard, setAskDiscard] = React.useState(false);
  const [sentOpen, setSentOpen] = React.useState(false);
  const router = useRouter();
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);
  /* Bumped when Insert in Shortcuts changes the text, so the page re-reads it. */
  const [revision, setRevision] = React.useState(0);
  const shortcuts = useShortcutSuggestion();
  const pending = usePendingOrders();
  const signing = useOrderSigning();
  const entry = pending[queue.key];
  const stage = entry ? pendingOrderStage(entry, signing) : "drafting";
  const finished = stage !== "drafting";
  const body: RichTextValue = draft.body ?? { html: "", text: "" };
  const empty = body.text.trim().length === 0;
  const { key, heading: queueHeading, caseNumber, origin } = queue;
  const title = orderTitle(draft);
  /* Where the drafter goes once this one is sent: the next order still in Drafting. */
  const nextDraft = nextDraftOrder(pending, signing, queue.key);
  /* What at this hearing its person has not signed yet, on the switch. */
  const recorded = useHearingEvidence(evidence?.hearingId ?? "");
  const unsigned = unsignedCount(recorded);

  /* Once there are words, the order is in Pending orders — every order, a hearing's or
     not (owner, 2026-10-14). One that asks for an exhibit or witness number is there from
     that item, since it holds the document or person from every other order. */
  const numbers = draft.blocks.some(
    (block) => block.kind === "item" && isNumberingItem(block.type),
  );
  React.useEffect(() => {
    if (empty && !numbers) return;
    noteOrderDraft({
      key,
      heading: queueHeading,
      caseNumber,
      origin,
      title,
      orderHref: window.location.pathname + window.location.search,
    });
  }, [empty, numbers, key, queueHeading, caseNumber, origin, title]);

  function finish() {
    if (empty) {
      setView("order");
      notify.neutral(t("orderEditor_typeTheOrderBeforeSendingIt"), { icon: PencilLineIcon });
      return;
    }
    if (appearances && !postingSettled(draft)) {
      setView("order");
      notify.neutral(t("orderEditor_setTheNextHearingsDateAnd"), { icon: PencilLineIcon });
      window.requestAnimationFrame(() =>
        window.document.getElementById("order-next-hearing")?.focus(),
      );
      return;
    }
    sendOrderForSigning({
      ...queue,
      title,
      orderHref: window.location.pathname + window.location.search,
    });
    markOrderReady(queue.key);
    setSentOpen(true);
  }

  /* Linked by the items on them (evidence-marking `EVM-16`). */
  const heldDocuments = numberedDocuments(draft.blocks).map((id) => ({
    id,
    name: context.numbering?.documents.find((document) => document.id === id)?.name ?? id,
  }));

  return (
    <div ref={rootRef} className="flex min-h-0 min-w-0 flex-1 flex-col" style={bands}>
      <OrderEditorHeader
        heading={heading}
        facts={facts}
        panelOpen={view !== "workflow" && panelOpen}
        onPanelToggle={() => {
          /* In Workflow the right is the workflow's; the case file comes back with the
             order view. */
          if (view === "workflow") {
            setView("order");
            setPanelOpen(true);
          } else setPanelOpen((open) => !open);
        }}
        navAction={navAction}
      />

      <div
        className={cn(
          "grid min-w-0 flex-1 items-start gap-6 bg-muted p-6 md:p-8 lg:pb-0 dark:bg-background",
          /* Workflow: the order stays where it was, read only, and the workflow takes
             the right — the main work, so the wider share (owner, 2026-10-14). */
          view === "workflow"
            ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]"
            : /* The panel wide enough to read a filed paper in, the order the larger
                 share still (owner, 2026-10-15). */
              panelOpen &&
                "lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]",
        )}
      >
        <div className="flex min-w-0 flex-col gap-4 lg:pb-8">
          <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <SegmentedControl
              type="single"
              size="compact"
              value={view}
              onValueChange={(next) => {
                if (next === "order" || next === "workflow") setView(next);
                else if (next === "evidence" && evidence) {
                  /* Nothing recorded yet: open on a new statement, not an empty state. */
                  if (recorded.length === 0) startEvidenceRecord(evidence);
                  setView(next);
                }
              }}
              aria-label={t("orderEditor_whatToWorkOn")}
            >
              <SegmentedControlItem value="order">{t("orderEditor_order")}</SegmentedControlItem>
              <SegmentedControlItem value="workflow">
                {t("orderEditor_orderData")}
              </SegmentedControlItem>
              {/* What was taken at this hearing is the third thing worked on here
                  (owner, 2026-10-28; rename 2026-10-29). "Record statements": one
                  screen for complainant evidence, witness deposition and
                  examination of the accused. "Evidence" already names marked
                  exhibits. Only a hearing's order has one. */}
              {evidence ? (
                <SegmentedControlItem value="evidence">
                  {t("orderEditor_recordStatements")}
                  {unsigned > 0 ? (
                    <Badge variant="warning" className="ml-1.5 tabular-nums">
                      {unsigned}
                      <span className="sr-only"> {t("orderEditor_notSignedLowercase")}</span>
                    </Badge>
                  ) : null}
                </SegmentedControlItem>
              ) : null}
            </SegmentedControl>
            <OrderTypeControl
              draft={draft}
              setDraft={setDraft}
              orderKey={queue.key}
              locked={signing[queue.key] === "signed"}
            />
            {view === "evidence" ? null : finished ? (
              <OrderProgress stage={stage} workflowComplete={Boolean(entry?.workflowComplete)} />
            ) : view === "order" ? (
              <div className="flex items-center gap-3">
                <span className="hidden text-body-compact text-muted-foreground sm:inline">
                  {t.rich("orderEditor_typeForAShortcut", {
                    kbd: (chunks) => <kbd className="font-mono">{chunks}</kbd>,
                  })}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShortcutsOpen(true)}
                >
                  {t("orderEditor_shortcuts")}
                </Button>
              </div>
            ) : null}
          </div>

          {view === "evidence" && evidence ? (
            <EvidenceView context={evidence} />
          ) : view === "workflow" || finished ? (
            <OrderPaperView
              frame={frame}
              value={body}
              status={paperStatus(stage)}
              parts={orderPaperRecitals(draft, appearances)}
            />
          ) : (
            <OrderPaperEditor
              frame={frame}
              parts={orderPaperFields({
                draft,
                setDraft,
                today,
                appearances,
                onChange: () => noteOrderTextEdited(queue.key),
              })}
              value={body}
              revision={revision}
              onChange={(value) => {
                setDraft((current) => ({ ...current, body: value }));
                /* Edited after its workflow was completed: the workflow goes back to
                   incomplete (owner, 2026-10-14). */
                noteOrderTextEdited(queue.key);
              }}
              suggestion={shortcuts}
            />
          )}
        </div>

        {view === "workflow" ? (
          <div className="min-w-0 lg:pb-8">
            <OrderWorkflowFields
              draft={draft}
              setDraft={setDraft}
              today={today}
              applications={applications}
              onOpenApplication={onOpenApplication}
              context={context}
              purpose={purpose}
              inHearing={Boolean(appearances)}
              fixedIds={fixedIds}
              disabled={stage === "triggered" || Boolean(entry?.workflowComplete)}
              orderText={body.text}
              titleLocked={stage === "triggered"}
              applicationItem={applicationItem}
              orderKey={queue.key}
            />
          </div>
        ) : panelOpen ? (
          <OrderCasePanel
            className="lg:sticky lg:top-(--order-panel-top) lg:h-(--order-panel-fill) lg:rounded-b-none lg:border-b-0"
            links={draft.links}
            held={heldDocuments}
            onLinksChange={(links) => setDraft((current) => ({ ...current, links }))}
            disabled={false}
            historyContent={historyContent}
            dataFlagsContent={dataFlagsContent}
          />
        ) : null}
      </div>

      <footer
        data-order-foot=""
        className="sticky bottom-0 z-30 border-t border-hairline bg-card px-6 py-3 md:px-8 md:py-4"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex min-h-10 items-center">
            {finished ? (
              <Button asChild variant="link" className="-ml-3">
                <Link href={pendingOrderHref(queue.key)}>
                  {t("orderEditor_openInPendingOrders")}
                </Link>
              </Button>
            ) : !empty || entry ? (
              /* `DFT-06`: the order drafter may discard a draft; it issues nothing and
                 records nothing on the case. */
              <Button
                type="button"
                variant="destructive-ghost"
                className="-ml-3"
                onClick={() => setAskDiscard(true)}
              >
                {t("orderEditor_discardDraft")}
              </Button>
            ) : null}
          </div>
          {stage === "awaiting-signature" ? (
            /* Not signed yet: it can come back to be edited further (owner,
               2026-10-14). */
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-fit"
              onClick={() => {
                moveOrderBackToDraft(queue.key, signing);
                returnOrderToDraft(queue.key);
                setView("order");
                notify.neutral(t("orderEditor_backToDraftSendItFor"), { icon: Undo2Icon });
              }}
            >
              {t("orderEditor_moveBackToDraft")}
            </Button>
          ) : null}
          {finished ? null : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <OrderSaveIndicator />
              <Button
                type="button"
                className="w-full sm:w-fit"
                onClick={() => {
                  if (empty || (appearances && !postingSettled(draft))) {
                    finish();
                    return;
                  }
                  setAskOpen(true);
                }}
              >
                {t("orderEditor_sendForSigning")}
              </Button>
            </div>
          )}
        </div>
      </footer>

      <AlertDialog open={askOpen} onOpenChange={setAskOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("orderEditor_sendThisOrderForSigning")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("orderEditor_itGoesToTheMagistrateIn")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common_back")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => finish()}>
              {t("orderEditor_sendForSigning")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Sent: the drafter's next move is the next draft, or the list (owner,
          2026-10-21). With no draft left, staying on this order is the other way out;
          otherwise Escape stays, to move it back to draft. */}
      <AlertDialog open={sentOpen} onOpenChange={setSentOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("orderEditor_sentForSigning")}</AlertDialogTitle>
            <AlertDialogDescription>
              It is in Pending orders, awaiting the magistrate.{" "}
              {nextDraft
                ? `Next draft: ${nextDraft.heading}, ${nextDraft.caseNumber}.`
                : "No other drafts are waiting."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {nextDraft ? null : <AlertDialogCancel>{t("orderEditor_stayHere")}</AlertDialogCancel>}
            <AlertDialogAction
              variant={nextDraft ? "outline" : "default"}
              onClick={() => router.push(pendingOrdersHref(nextDraft ? "drafting" : undefined))}
            >
              {t("orderEditor_backToPendingOrders")}
            </AlertDialogAction>
            {nextDraft ? (
              <AlertDialogAction onClick={() => router.push(nextDraft.orderHref)}>
                {t("orderEditor_nextDraft")}
              </AlertDialogAction>
            ) : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={askDiscard} onOpenChange={setAskDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <ConfirmMark danger icon={FileXIcon} />
            <AlertDialogTitle>{t("orderEditor_discardThisDraft")}</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="block">{t("orderEditor_itsTextAndOrderDataAre")}</span>
              <IrreversibleNote>{t("orderEditor_thisCannotBeUndone")}</IrreversibleNote>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("orderEditor_keepTheDraft")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setDraft(() => EMPTY_ORDER_DRAFT);
                removePendingOrder(queue.key);
                setView("order");
                notify.neutral(t("orderEditor_draftDiscarded"), { icon: Trash2Icon });
              }}
            >
              {t("orderEditor_discardDraft")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <OrderShortcutsDialog
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
        onInsert={(shortcut) => {
          setDraft((current) => ({
            ...current,
            body: appendShortcut(current.body ?? { html: "", text: "" }, shortcut),
          }));
          noteOrderTextEdited(queue.key);
          setRevision((value) => value + 1);
          setShortcutsOpen(false);
        }}
      />

      {applicationDialog?.((id, decision) => decideOnly(setDraft, id, decision))}
    </div>
  );
}
