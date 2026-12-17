"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowRightIcon, CircleAlertIcon } from "lucide-react";

import { TABLE_CELL, TABLE_HEAD, TABLE_HEAD_ROW, tableBodyClass, tableRowClass } from "@/components/chrome/table-plate";
import { Identifier } from "@/components/chrome/identifier";
import { useCourtDocket } from "@/components/employee/docket-table";
import { useCourtRole } from "@/components/employee/use-court-role";
import { ListFooter } from "@/components/employee/list-footer";
import { NotBuiltDialog } from "@/components/employee/not-built-dialog";
import { QueueAnnouncer } from "@/components/employee/queue-announcer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  COVER_BACK_DAYS,
  PAYMENT_PENDING_DAYS,
  SUMMONS_UPDATE_DAYS,
  coverNotBack,
  coverNotSubmitted,
  holdsCmoView,
  summonsWithoutUpdate,
  unpaidProcess,
  type StuckProcess,
} from "@/lib/employee/cmo-view";
import { COURT_LIMITS, DAY_MS, STAGES, daysBetween, stageByKey, type CourtDocket, type DocketCase } from "@/lib/employee/court-docket";
import { formatDay } from "@/lib/employee/court-flow";
import { forYouListHref, FOR_YOU_LISTS, type ForYouListId } from "@/lib/employee/for-you-lists";
import { PAGE_SIZE, type HearingsPageSize } from "@/lib/employee/hearings";
import { HEARING_SOON_DAYS } from "@/lib/employee/magistrate-dashboard";
import { JUDGMENT_DUE_DAYS, farOffCases, reservedForJudgment, silentCases, undatedCases } from "@/lib/employee/magistrate-view";
import { formatCount } from "@/lib/employee/register-rows";
import { dashList, type ListRow } from "@/lib/employee/role-dashboard";
import { rowActivation, rowOpener, rowOpenerClass } from "@/lib/employee/row-activation";
import { cn } from "@/lib/utils";

/**
 * The seats' own lists, each in two sizes (owner, 2026-11-15): a card on the "For you" tab
 * — the count as its headline, one fact, the three most urgent cases, and the way to all
 * of them — and the whole list on a page of its own, with its columns and pagination.
 *
 * The magistrate's (note 1.2, Magistrate b–d, and the cases reserved for judgment) and the
 * CMO / FSO's (CMO/FSO a–c, canvas round 19, owner, 2026-11-17). The CMO's two cover items
 * (3b(b), 3d) have no data to count yet, so they are not lists and show no card.
 *
 * A list with no cases shows no card on the tab (owner, 2026-11-17); its card comes back
 * once a case is on it. Its own page still says "none" when reached by its address.
 */

export const PANEL = "flex min-w-0 flex-col gap-4 rounded-xl border border-hairline bg-card p-4 shadow-raised sm:p-6";

/** A list's card sits inside the "Cases waiting on you" panel (owner, 2026-11-16), its
    title a step under the panel's own heading. The card keeps the panel's edge, without
    its shadow, so one raised surface holds the four. Tighter on a phone, where its
    padding comes inside the panel's. */
const CARD = "flex min-w-0 flex-col gap-4 rounded-xl border border-hairline bg-card p-3 sm:p-6";

export const dayCount = (n: number) => `${formatCount(n)} ${n === 1 ? "day" : "days"}`;

/* ------------------------------------------------------------- the table */

export type Column<T> = { header: string; cell: (row: T) => React.ReactNode; numeric?: boolean };

/** A list's row: its case, and a key where one case can be on a list twice (two processes). */
type Row = { case: DocketCase; key?: string };

/**
 * A list whose rows open the case they name: the court queues' row (cause title as the
 * opener, the case number beside it) on the dashboard's table plate, with the shared
 * footer. The list's own page. With no `onOpen` the rows lead nowhere and stay still
 * under the pointer: the CMO's no-next-hearing list, where the note asks for no link.
 */
export function CaseTable<T extends Row>({
  id,
  caption,
  rows,
  columns,
  onOpen,
}: {
  id: string;
  caption: string;
  rows: T[];
  columns: Column<T>[];
  onOpen?: (c: DocketCase, row: T) => void;
}) {
  const [pageSize, setPageSize] = React.useState<HearingsPageSize>(PAGE_SIZE);
  const [page, setPage] = React.useState(1);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * pageSize;
  const pageRows = rows.slice(start, start + pageSize);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <QueueAnnouncer from={start + 1} to={start + pageRows.length} total={rows.length} />
      <div className="min-w-0 overflow-x-auto">
        <Table className="w-full border-separate border-spacing-0 text-body-compact">
          <caption className="sr-only">{caption}</caption>
          <TableHeader>
            <TableRow className={TABLE_HEAD_ROW}>
              <TableHead className={cn(TABLE_HEAD, "min-w-64 whitespace-normal")}>Case name</TableHead>
              <TableHead className={cn(TABLE_HEAD, "whitespace-nowrap")}>Case number</TableHead>
              {columns.map((column) => (
                <TableHead key={column.header} className={cn(TABLE_HEAD, "whitespace-nowrap", column.numeric && "text-right")}>
                  {column.header}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody className={tableBodyClass({ hover: Boolean(onOpen) })}>
            <tr aria-hidden="true">
              <td colSpan={columns.length + 2} className="h-2 p-0" />
            </tr>
            {pageRows.map((row) => (
              <TableRow key={row.key ?? row.case.id} {...(onOpen ? rowActivation(tableRowClass()) : { className: tableRowClass({ hover: false }) })}>
                <TableCell className={cn(TABLE_CELL, "min-w-64 font-medium whitespace-normal")}>
                  {onOpen ? (
                    <button type="button" onClick={() => onOpen(row.case, row)} {...rowOpener} className={rowOpenerClass}>
                      <span className="sr-only">Open </span>
                      {row.case.title}
                    </button>
                  ) : (
                    row.case.title
                  )}
                </TableCell>
                <TableCell className={cn(TABLE_CELL, "whitespace-nowrap")}>
                  <Identifier value={row.case.caseNumber} label="case number" />
                </TableCell>
                {columns.map((column) => (
                  <TableCell key={column.header} className={cn(TABLE_CELL, "whitespace-nowrap", column.numeric && "text-right tabular-nums")}>
                    {column.cell(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ListFooter
        id={`${id}-page-size`}
        from={start + 1}
        to={start + pageRows.length}
        total={rows.length}
        page={current}
        pageCount={pageCount}
        onPageChange={setPage}
        pageSize={pageSize}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />
    </div>
  );
}

/**
 * A card's preview: a picture of the list, not the list (owner, 2026-11-16) — its first
 * rows in a beige well, as the empty card's well, with no column headers and nothing to
 * click or copy. Each row is the case, its number, and the list's one figure; a screen
 * reader hears what the figure is. The number sits under the name on a phone.
 */
export function PreviewList<T extends Row>({ label, rows, figure }: { label: string; rows: T[]; figure: Column<T> }) {
  return (
    <ul aria-label={label} className="flex min-w-0 flex-col rounded-xl bg-surface-sunken px-4">
      {rows.map((row) => (
        <li
          key={row.key ?? row.case.id}
          className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-hairline py-3 text-body-compact last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto_auto]"
        >
          <span className="min-w-0">
            <span className="block font-medium text-pretty">{row.case.title}</span>
            <span className="block text-muted-foreground sm:hidden">
              <Identifier value={row.case.caseNumber} label="case number" copyable={false} />
            </span>
          </span>
          <span className="hidden whitespace-nowrap sm:block">
            <Identifier value={row.case.caseNumber} label="case number" copyable={false} />
          </span>
          <span className="text-right whitespace-nowrap tabular-nums">
            <span className="sr-only">{figure.header}: </span>
            {figure.cell(row)}
          </span>
        </li>
      ))}
    </ul>
  );
}

const stageCell = <T extends Row>(): Column<T> => ({
  header: "Stage",
  cell: (row) => (row.case.stage ? stageByKey(row.case.stage).label : "–"),
});

/* ------------------------------------------------------------- the lists */

type ListSpec<T extends Row> = {
  id: ForYouListId;
  title: string;
  href: string;
  rows: T[];
  /** The one fact beside the count, on the list's page: the worst case, not the rule. */
  fact: string;
  /** The same fact as the card's line under its title. `warn` draws its figure in amber:
      every list's worst case is past its own limit (no date, the usual gap, 60 silent
      days), and the reserved list's once any case waits past 10 days (owner, 2026-11-16). */
  stat: { value: number; days?: boolean; label: string; warn?: boolean } | null;
  /** What puts a case on the list, said on the list's own page. */
  rule?: string;
  /** The whole card when there are none: "none in the last 60 days". */
  empty: string;
  /** The card's one figure per case, beside its name and number; `header` names it for a
      screen reader, as the preview shows no column headers. */
  preview: Column<T>;
  /** The page's columns, as the tab carried them. */
  full: Column<T>[];
  /** Where a row leads; none is built, so a row ends on "not built yet". `null`: rows
      lead nowhere. */
  opens: string | null;
  /** Where a row leads when its rows lead to different places: the process list, where an
      unpaid process opens its payment and a summons its status. */
  opensRow?: (row: T) => string;
  /** The list's parts, as tabs over its table (owner, 2026-12-16, board 8): the same parts
      the magistrate's dashboard card counts, each opening here by `?part=`. */
  parts?: { id: string; label: string; urgent?: boolean; test: (row: T) => boolean }[];
};

/** Days waiting, flagged once past the judgment-stage limit. */
const waiting = (days: number) =>
  days > JUDGMENT_DUE_DAYS ? (
    <Badge variant="warning">
      <CircleAlertIcon aria-hidden data-icon="inline-start" />
      {dayCount(days)}
      <span className="sr-only">, over {JUDGMENT_DUE_DAYS} days</span>
    </Badge>
  ) : (
    dayCount(days)
  );

const nextHearing: Column<Row> = {
  header: "Next hearing",
  cell: (r) => (r.case.nextHearing === null ? "–" : formatDay(r.case.nextHearing)),
};

const titleOf = (id: ForYouListId) => FOR_YOU_LISTS.find((l) => l.id === id)!.title;

/**
 * A process figure with what it is under it: with no column headers, a bare day count
 * would not say whose days they are.
 */
const withCaption = (main: React.ReactNode, caption: string) => (
  <>
    {main}
    <span className="block text-caption text-muted-foreground">{caption}</span>
  </>
);

/**
 * Calls `visit` with the list's spec: one place that knows every list's columns. `noDates`:
 * a seat that gives no dates is reading, so no-next-hearing rows lead nowhere (the CMO /
 * FSO, note 1.2, 3c; the bench clerk, owner 2026-12-17).
 */
function withList<R>(
  id: ForYouListId,
  docket: CourtDocket,
  noDates: boolean,
  visit: <T extends Row>(spec: ListSpec<T>) => R,
): R {
  const base = { id, title: titleOf(id), href: forYouListHref(id) };
  switch (id) {
    case "reserved": {
      const rows = reservedForJudgment(docket);
      const late = rows.filter((r) => r.days > JUDGMENT_DUE_DAYS).length;
      return visit({
        ...base,
        rows,
        fact: late ? `${formatCount(late)} over ${JUDGMENT_DUE_DAYS} days` : `none over ${JUDGMENT_DUE_DAYS} days`,
        stat: { value: late, label: `over ${JUDGMENT_DUE_DAYS} days`, warn: late > 0 },
        empty: "none",
        preview: { header: "Waiting", cell: (r) => waiting(r.days) },
        full: [
          { header: "Reserved on", cell: (r) => formatDay(r.since) },
          { header: "Waiting", numeric: true, cell: (r) => waiting(r.days) },
          nextHearing,
        ],
        opens: "the case file, to write the judgment",
        parts: [
          { id: "over", label: `Over ${JUDGMENT_DUE_DAYS} days`, urgent: true, test: (r) => r.days > JUDGMENT_DUE_DAYS },
          { id: "within", label: `Within ${JUDGMENT_DUE_DAYS} days`, test: (r) => r.days <= JUDGMENT_DUE_DAYS },
        ],
      });
    }
    case "undated": {
      const rows = undatedCases(docket);
      return visit({
        ...base,
        rows,
        fact: rows.length ? `longest ${dayCount(rows[0].days)} since a hearing` : "",
        stat: rows.length ? { value: rows[0].days, days: true, label: "longest since a hearing", warn: true } : null,
        empty: "none",
        preview: { header: "Since last hearing", cell: (r) => dayCount(r.days) },
        full: [
          stageCell(),
          { header: "Last hearing", cell: (r) => (r.case.previousPosting === null ? "–" : formatDay(r.case.previousPosting)) },
          { header: "Since", numeric: true, cell: (r) => dayCount(r.days) },
        ],
        opens: noDates ? null : "the scheduling flow for this case",
      });
    }
    case "far": {
      /* Furthest past the stage's usual gap in days, as the card's columns read (owner,
         2026-11-15); the rule that puts a case here is unchanged. */
      const rows = farOffCases(docket).sort((a, b) => b.gap - b.usual - (a.gap - a.usual));
      return visit({
        ...base,
        rows,
        fact: rows.length ? `up to ${dayCount(rows[0].gap - rows[0].usual)} past the usual gap` : "",
        stat: rows.length ? { value: rows[0].gap - rows[0].usual, days: true, label: "most past the usual gap", warn: true } : null,
        rule: "Listed more than twice the usual gap for the case's stage",
        empty: "none",
        /* The gap, the stage's usual under it: with no column headers, two bare day
           counts side by side would not say which is which. */
        preview: {
          header: "Gap",
          cell: (r) => (
            <>
              {dayCount(r.gap)}
              <span className="block text-caption text-muted-foreground">usual {dayCount(r.usual)}</span>
            </>
          ),
        },
        full: [
          stageCell(),
          { header: "Last hearing", cell: (r) => formatDay(r.case.previousPosting!) },
          { header: "Next hearing", cell: (r) => formatDay(r.case.nextHearing!) },
          { header: "Gap", numeric: true, cell: (r) => dayCount(r.gap) },
          { header: "Usual for the stage", numeric: true, cell: (r) => dayCount(r.usual) },
        ],
        opens: "the case file",
      });
    }
    case "silent": {
      const rows = silentCases(docket);
      return visit({
        ...base,
        rows,
        fact: rows.length ? `longest ${dayCount(rows[0].days)} without activity` : "",
        stat: rows.length ? { value: rows[0].days, days: true, label: "longest without activity", warn: true } : null,
        rule: `No hearing, filing, process step or deposition for ${COURT_LIMITS.silentDays} days · not on the long pending register`,
        empty: `none in the last ${COURT_LIMITS.silentDays} days`,
        preview: { header: "Silent for", cell: (r) => dayCount(r.days) },
        full: [
          stageCell(),
          { header: "Last activity", cell: (r) => `${r.what} · ${formatDay(r.last)}` },
          { header: "Silent for", numeric: true, cell: (r) => dayCount(r.days) },
          nextHearing,
        ],
        opens: "the case file",
      });
    }
    case "unpaid": {
      const rows = unpaidProcess(docket);
      return visit({
        ...base,
        rows,
        fact: rows.length ? `longest ${dayCount(rows[0].days)} since issued` : "",
        stat: rows.length ? { value: rows[0].days, days: true, label: "longest since issued", warn: true } : null,
        rule: `Process issued more than ${PAYMENT_PENDING_DAYS} days ago and not paid`,
        empty: "none",
        preview: { header: "Unpaid for", cell: (r) => withCaption(dayCount(r.days), r.process.type) },
        full: [
          stageCell(),
          { header: "Process", cell: (r) => r.process.type },
          { header: "Issued", cell: (r) => formatDay(r.process.issued) },
          { header: "Unpaid for", numeric: true, cell: (r) => dayCount(r.days) },
          nextHearing,
        ],
        opens: "the payment task for this process",
      });
    }
    case "summons": {
      const rows = summonsWithoutUpdate(docket);
      return visit({
        ...base,
        rows,
        fact: rows.length ? `longest ${dayCount(rows[0].days)} since sent` : "",
        stat: rows.length ? { value: rows[0].days, days: true, label: "longest since sent", warn: true } : null,
        rule: `Summons sent more than ${SUMMONS_UPDATE_DAYS} days ago, with no delivery or return recorded`,
        empty: "none",
        preview: { header: "No update for", cell: (r) => withCaption(dayCount(r.days), `sent ${formatDay(r.process.paid!)}`) },
        full: [
          stageCell(),
          { header: "Sent", cell: (r) => formatDay(r.process.paid!) },
          { header: "No update for", numeric: true, cell: (r) => dayCount(r.days) },
          nextHearing,
        ],
        opens: "the case's process status",
      });
    }
    case "chase": {
      /* Both process lists, longest wait first; one case can be on it twice, for two processes. */
      type ChaseRow = StuckProcess & { key: string; unpaid: boolean };
      const rows: ChaseRow[] = [
        ...unpaidProcess(docket).map((r) => ({ ...r, key: `unpaid-${r.case.id}-${r.process.type}`, unpaid: true })),
        ...summonsWithoutUpdate(docket).map((r) => ({ ...r, key: `summons-${r.case.id}-${r.process.type}`, unpaid: false })),
      ].sort((a, b) => b.days - a.days);
      return visit<ChaseRow>({
        ...base,
        rows,
        fact: rows.length ? `longest ${dayCount(rows[0].days)} waiting` : "",
        stat: rows.length ? { value: rows[0].days, days: true, label: "longest waiting", warn: true } : null,
        rule: `Process not paid ${PAYMENT_PENDING_DAYS} days after it was issued, or a summons with no update ${SUMMONS_UPDATE_DAYS} days after it was sent`,
        empty: "none",
        preview: { header: "Waiting", cell: (r) => withCaption(dayCount(r.days), r.unpaid ? `${r.process.type}, unpaid` : "Summons, no update") },
        full: [
          stageCell(),
          { header: "Process", cell: (r) => r.process.type },
          { header: "Waiting on", cell: (r) => (r.unpaid ? "Payment" : "An update") },
          { header: "Since", cell: (r) => formatDay(r.unpaid ? r.process.issued : r.process.paid!) },
          { header: "Waiting", numeric: true, cell: (r) => dayCount(r.days) },
          nextHearing,
        ],
        opens: "the case's process status",
        opensRow: (r) => (r.unpaid ? "the payment task for this process" : "the case's process status"),
        parts: [
          {
            id: "soon",
            label: `Hearing in ${HEARING_SOON_DAYS} days`,
            urgent: true,
            test: (r) => r.case.nextHearing !== null && daysBetween(docket.today, r.case.nextHearing) <= HEARING_SOON_DAYS,
          },
          { id: "unpaid", label: "Unpaid", test: (r) => r.unpaid },
          { id: "no-update", label: "No update", test: (r) => !r.unpaid },
        ],
      });
    }
    /* The bench clerk's lists (note 1.2 §4 C–D, owner 2026-12-17) read the dashboard's own
       rows, so the card's count and its page's always agree. */
    case "hearingSoon": {
      const rows = dashList("hearingSoon", docket).rows ?? [];
      const soonest = rows.length ? rows[0].days : 0;
      return visit<ListRow>({
        ...base,
        rows,
        fact: rows.length ? (soonest === 0 ? "the nearest hearing today" : `the nearest hearing in ${dayCount(soonest)}`) : "",
        stat: rows.length ? { value: soonest, days: true, label: "to the nearest hearing", warn: true } : null,
        rule: `Process not paid or not served, with the hearing ${COURT_LIMITS.process.hearingWithinDays} days off or nearer`,
        empty: "none",
        preview: { header: "Hearing in", cell: (r) => withCaption(dayCount(r.days), r.note ?? "Process") },
        full: [
          stageCell(),
          { header: "Pending", cell: (r) => r.note ?? "–" },
          nextHearing,
          { header: "Hearing in", numeric: true, cell: (r) => (r.days === 0 ? "Today" : dayCount(r.days)) },
        ],
        opens: "the case's process status",
      });
    }
    case "undelivered": {
      const rows = dashList("undelivered", docket).rows ?? [];
      return visit<ListRow>({
        ...base,
        rows,
        fact: rows.length ? `longest ${dayCount(rows[0].days)} since paid` : "",
        stat: rows.length ? { value: rows[0].days, days: true, label: "longest since paid", warn: true } : null,
        rule: `Process paid for more than ${COURT_LIMITS.process.deliveryPendingDays} days ago and not delivered`,
        empty: "none",
        preview: { header: "Not delivered for", cell: (r) => withCaption(dayCount(r.days), r.note ?? "Process") },
        full: [
          stageCell(),
          { header: "Process", cell: (r) => r.note ?? "–" },
          { header: "Paid", cell: (r) => formatDay(docket.today - r.days * DAY_MS) },
          { header: "Not delivered for", numeric: true, cell: (r) => dayCount(r.days) },
          nextHearing,
        ],
        opens: "the case's process status",
      });
    }
    case "overdue": {
      /* One list, its stages as parts (owner, 2026-12-17): the card counts them together. */
      const rows = dashList("overdue", docket).rows ?? [];
      const limit = (r: ListRow) => (r.case.stage ? COURT_LIMITS.stages[r.case.stage] : 0);
      return visit<ListRow>({
        ...base,
        rows,
        fact: rows.length ? `longest ${dayCount(rows[0].days)} in a stage` : "",
        stat: rows.length ? { value: rows[0].days, days: true, label: "longest in a stage", warn: true } : null,
        rule: `Longer in the stage than its limit: ${STAGES.map((st) => `${st.label} ${COURT_LIMITS.stages[st.key]}`).join(" · ")} days`,
        empty: "none",
        preview: { header: "In the stage", cell: (r) => withCaption(dayCount(r.days), `limit ${dayCount(limit(r))}`) },
        full: [
          stageCell(),
          { header: "Limit", numeric: true, cell: (r) => dayCount(limit(r)) },
          { header: "In the stage", numeric: true, cell: (r) => dayCount(r.days) },
          nextHearing,
        ],
        opens: "the case file",
        parts: STAGES.map((st) => ({ id: st.key, label: st.label, test: (r: ListRow) => r.case.stage === st.key })),
      });
    }
    /* The cover lists are demo data: DRISTI records no covers (`cmo-view.ts`, owner
       2026-12-17). The payment date stands in for the day a cover went out. */
    case "coverNotSubmitted": {
      const rows = coverNotSubmitted(docket);
      return visit({
        ...base,
        rows,
        fact: rows.length ? `longest ${dayCount(rows[0].days)} since paid` : "",
        stat: rows.length ? { value: rows[0].days, days: true, label: "longest since paid", warn: true } : null,
        rule: "Process paid for, cover not handed in",
        empty: "none",
        preview: { header: "Cover not in for", cell: (r) => withCaption(dayCount(r.days), r.process.type) },
        full: [
          stageCell(),
          { header: "Process", cell: (r) => r.process.type },
          { header: "Paid", cell: (r) => formatDay(r.process.paid!) },
          { header: "Cover not in for", numeric: true, cell: (r) => dayCount(r.days) },
          nextHearing,
        ],
        opens: "the case's process status",
      });
    }
    case "coverNotBack": {
      const rows = coverNotBack(docket);
      return visit({
        ...base,
        rows,
        fact: rows.length ? `longest ${dayCount(rows[0].days)} since sent` : "",
        stat: rows.length ? { value: rows[0].days, days: true, label: "longest since sent", warn: true } : null,
        rule: `Cover sent and not back, with the hearing ${COVER_BACK_DAYS} days off or nearer`,
        empty: "none",
        preview: { header: "Not back for", cell: (r) => withCaption(dayCount(r.days), r.process.type) },
        full: [
          stageCell(),
          { header: "Process", cell: (r) => r.process.type },
          { header: "Sent", cell: (r) => formatDay(r.process.paid!) },
          { header: "Not back for", numeric: true, cell: (r) => dayCount(r.days) },
          nextHearing,
        ],
        opens: "the case's process status",
      });
    }
  }
}

const capitalise = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** "32 cases": the count, then its noun. */
const caseWord = (n: number) => (n === 1 ? "case" : "cases");

/* ------------------------------------------------------------- the card */

export const PREVIEW_ROWS = 3;

/**
 * The advocate case file's paper stack (`public/illustrations/case-document-stack.png`),
 * redrawn as vector in the theme's own colours: the bitmap, scaled down with its baked
 * shadow, drew soft rough edges (owner, 2026-11-15). Two sheets fanned behind a front
 * sheet with a thumbnail, a heading and three paragraphs of lines. Decorative.
 */
function PaperStack() {
  const sheet = { fill: "var(--color-card)", stroke: "var(--color-hairline)", strokeWidth: 1 } as const;
  const ink = "var(--color-track)";
  const lines: [number, number][] = [
    [46, 52], [53, 44], [60, 36],
    [69, 52], [76, 44], [83, 36],
  ];
  return (
    <svg viewBox="0 0 96 112" aria-hidden className="h-32 w-28">
      <rect x="16" y="14" width="64" height="84" rx="5" transform="rotate(9 48 56)" {...sheet} />
      <rect x="16" y="14" width="64" height="84" rx="5" transform="rotate(-6 48 56)" {...sheet} />
      <rect x="16" y="12" width="64" height="86" rx="5" {...sheet} />
      <rect x="23" y="20" width="11" height="11" rx="2" fill={ink} />
      <rect x="38" y="21" width="35" height="3" rx="1.5" fill={ink} />
      <rect x="38" y="27" width="22" height="3" rx="1.5" fill={ink} />
      <rect x="23" y="37" width="50" height="3" rx="1.5" fill={ink} />
      {lines.map(([y, w]) => (
        <rect key={y} x="23" y={y} width={w} height="3" rx="1.5" fill={ink} />
      ))}
    </svg>
  );
}

/** Whether a list has any case on it today: the tab shows a card only for those. */
export function forYouListHasCases(id: ForYouListId, docket: CourtDocket): boolean {
  return withList(id, docket, false, (spec) => spec.rows.length > 0);
}

/**
 * The tab when none of the seat's lists has a case: the paper-stack illustration from the
 * advocate's case file (owner, 2026-11-15) in the beige well, as an empty card drew it.
 */
export function NothingWaiting() {
  return (
    <Empty className="rounded-xl border-0 bg-surface-sunken p-6">
      <EmptyHeader>
        <EmptyMedia>
          <PaperStack />
        </EmptyMedia>
        <EmptyDescription className="text-body-compact">No cases waiting on you</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

/**
 * A card's count as a small tile, drawn as the page's date tile is, with what it counts
 * under it as the weekday sits under the day (owner, 2026-11-16). One tile for every
 * dashboard card, so the counts read alike across them.
 */
export function CountTile({ count, word }: { count: number; word?: string }) {
  return (
    <p className="flex shrink-0 flex-col items-center">
      <span className="flex h-14 min-w-14 items-center justify-center rounded-xl border border-hairline bg-card px-3 text-title-l font-semibold text-brand-muted-foreground tabular-nums">
        {formatCount(count)}
      </span>
      <span className="mt-1 text-caption text-muted-foreground"> {word ?? caseWord(count)}</span>
    </p>
  );
}

/**
 * A list card's frame, shared by the For you tab and the role dashboards: title, the worst
 * case on one line under it, the count as a small tile on the right (drawn as the page's
 * date tile is, "cases" under it as the weekday sits under the day; owner, 2026-11-16),
 * then the card's body and its footer. Amber only on a figure past a limit. `count`
 * `null` puts `badge` in the tile's place: a list DRISTI cannot count yet.
 */
export function ListCardFrame({
  headingId,
  title,
  stat,
  count,
  badge,
  headingLevel = "h2",
  children,
  footer,
}: {
  headingId: string;
  title: string;
  stat: { value: React.ReactNode; label: string; warn?: boolean } | null;
  count: number | null;
  badge?: React.ReactNode;
  /** The card's heading level where it sits under deeper headings. */
  headingLevel?: "h2" | "h3" | "h4";
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const Heading = headingLevel;
  return (
    <section aria-labelledby={headingId} className={CARD}>
      <div className="flex min-w-0 items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <Heading id={headingId} className="text-body font-semibold">
            {title}
          </Heading>
          {stat ? (
            <p className="text-body-compact text-muted-foreground tabular-nums">
              <span className={cn("font-semibold text-foreground", stat.warn && "text-warning-ink")}>{stat.value}</span>{" "}
              {stat.label}
            </p>
          ) : null}
        </div>
        {count === null ? <div className="shrink-0">{badge}</div> : <CountTile count={count} />}
      </div>
      {children}
      {footer ? (
        <div className="mt-auto flex min-w-0 flex-wrap items-center gap-3 border-t border-hairline pt-4">{footer}</div>
      ) : null}
    </section>
  );
}

/**
 * One list on the tab: title, the count as the headline with one fact, the three most
 * urgent cases (a still preview), then the way to all of them. Nothing when the list is
 * empty: the tab leaves the card out until a case is on it (owner, 2026-11-17).
 */
export function ForYouListCard({
  id,
  docket,
  headingLevel,
}: {
  id: ForYouListId;
  docket: CourtDocket;
  headingLevel?: "h2" | "h3" | "h4";
}) {
  return withList(id, docket, false, (spec) => {
    const n = spec.rows.length;
    if (!n) return null;
    return (
      <ListCardFrame
        headingId={`you-${spec.id}`}
        title={spec.title}
        headingLevel={headingLevel}
        stat={
          spec.stat
            ? {
                value: spec.stat.days ? dayCount(spec.stat.value) : formatCount(spec.stat.value),
                label: spec.stat.label,
                warn: spec.stat.warn,
              }
            : null
        }
        count={n}
        footer={
          <Button asChild variant="ghost" className="ml-auto">
            <Link href={spec.href}>
              View all
              <span className="sr-only"> {formatCount(n)} {spec.title.toLowerCase()}</span>
              <ArrowRightIcon aria-hidden data-icon="inline-end" />
            </Link>
          </Button>
        }
      >
        <PreviewList
          label={`${spec.title}, the first ${Math.min(n, PREVIEW_ROWS)} of ${formatCount(n)}`}
          rows={spec.rows.slice(0, PREVIEW_ROWS)}
          figure={spec.preview}
        />
      </ListCardFrame>
    );
  });
}

/* ------------------------------------------------------------- the page */

/** A list in full, on its own page: the count under the title, then every case. */
export function ForYouListScreen({ id }: { id: ForYouListId }) {
  const docket = useCourtDocket();
  const role = useCourtRole();
  const noDates = holdsCmoView(role) || role === "bench-clerk";
  const [opening, setOpening] = React.useState<{ item: string; opens: string } | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const asked = useSearchParams().get("part");
  return withList(id, docket, noDates, (spec) => {
    const n = spec.rows.length;
    const opens = spec.opens;
    /* A part with no cases shows no tab, and a list left with one part needs none. */
    const kept = (spec.parts ?? []).map((p) => ({ ...p, rows: spec.rows.filter(p.test) })).filter((p) => p.rows.length > 0);
    const parts = kept.length > 1 ? kept : [];
    const part = parts.some((p) => p.id === asked) ? (asked as string) : "all";
    const table = (rows: typeof spec.rows, key: string) => (
      <section aria-label={spec.title} className={PANEL}>
        <CaseTable
          id={`for-you-${spec.id}-${key}`}
          caption={spec.title}
          rows={rows}
          columns={spec.full}
          onOpen={opens === null ? undefined : (c, row) => setOpening({ item: c.title, opens: spec.opensRow?.(row) ?? opens })}
        />
      </section>
    );
    return (
      <div className="flex min-w-0 flex-1 flex-col gap-8 p-6 md:p-8">
        <header className="flex flex-col gap-2">
          <h1 className="text-title text-balance font-semibold">{spec.title}</h1>
          <p className="text-body text-muted-foreground tabular-nums">
            {n ? `${formatCount(n)} ${caseWord(n)} · ${spec.fact}` : capitalise(spec.empty)}
          </p>
          {spec.rule ? <p className="text-body-compact text-muted-foreground">{spec.rule}</p> : null}
        </header>
        {n && parts.length ? (
          /* The part sits in the address, so the dashboard card's count opens its tab and
             the way back keeps it. */
          <Tabs
            value={part}
            onValueChange={(next) => router.replace(next === "all" ? pathname : `${pathname}?part=${next}`, { scroll: false })}
            className="flex min-w-0 flex-col gap-6"
          >
            <div className="overflow-x-auto border-b border-hairline [scrollbar-width:none]">
              <TabsList variant="line" aria-label={`${spec.title}, by part`} className="h-10 w-max min-w-full justify-start rounded-none">
                <TabsTrigger value="all" className="h-10 flex-none gap-2 text-body-compact">
                  All <span className="font-normal tabular-nums">{formatCount(n)}</span>
                </TabsTrigger>
                {parts.map((p) => (
                  <TabsTrigger key={p.id} value={p.id} className="h-10 flex-none gap-2 text-body-compact">
                    {p.label}
                    <span className={cn("font-normal tabular-nums", p.urgent && "text-warning-ink")}>{formatCount(p.rows.length)}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
            {[{ id: "all", rows: spec.rows }, ...parts].map((p) => (
              <TabsContent key={p.id} value={p.id} className="min-w-0 outline-none">
                {p.id !== part ? null : table(p.rows, p.id)}
              </TabsContent>
            ))}
          </Tabs>
        ) : n ? (
          table(spec.rows, "all")
        ) : null}
        <NotBuiltDialog
          item={opening?.item ?? null}
          opens={opening?.opens ?? "the case file"}
          open={opening !== null}
          onOpenChange={(next) => {
            if (!next) setOpening(null);
          }}
        />
      </div>
    );
  });
}
