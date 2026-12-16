"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRightIcon, ConstructionIcon } from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";

import { useCourt } from "@/components/court/court-provider";
import { CaseListBox, useCaseList } from "@/components/employee/court-dashboard-attention";
import { JudgmentsPanel } from "@/components/employee/court-dashboard-for-you";
import { useCourtDocket } from "@/components/employee/docket-table";
import { dayCount, NothingWaiting } from "@/components/employee/for-you-lists";
import { ListFooter } from "@/components/employee/list-footer";
import { useCourtRole } from "@/components/employee/use-court-role";
import { AreaChart } from "@/components/tremor/AreaChart";
import { Badge } from "@/components/tremor/Badge";
import { BarChart } from "@/components/tremor/BarChart";
import { BarList } from "@/components/tremor/BarList";
import { CategoryBar } from "@/components/tremor/CategoryBar";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRoot,
  TableRow,
} from "@/components/tremor/Table";
import { getColorClassName, type AvailableChartColorsKeys } from "@/components/tremor/utils";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { CourtId } from "@/lib/court/profiles";
import { courtRoleLabel } from "@/lib/employee/content";
import {
  DAY_MS,
  gapHistogram,
  monthKey,
  monthShortLabel,
  monthStart,
  stageByKey,
  type CourtDocket,
} from "@/lib/employee/court-docket";
import { closedCases, formatDay, type Period } from "@/lib/employee/court-flow";
import { forYouListHref } from "@/lib/employee/for-you-lists";
import { PAGE_SIZE, type HearingsPageSize } from "@/lib/employee/hearings";
import { judgmentTarget, subscribeToJudgmentTarget } from "@/lib/employee/judgment-target";
import { formatCount } from "@/lib/employee/register-rows";
import {
  courtHealth,
  dashboardSeat,
  dashList,
  filedAgainstClosed,
  processTimes,
  recentRegisters,
  SEAT_LAYOUT,
  stageCounts,
  type DashboardSeat,
  type DashList,
  type ExploreId,
  type HealthId,
  type HealthStat,
  type ListId,
  type ListRow,
} from "@/lib/employee/role-dashboard";
import { cn } from "@/lib/utils";

/**
 * `/employee`: the role dashboards, rebuilt on a dashboard kit (owner, 2026-12-15: "look for
 * dashboard specific ui library"; the DS primitive rule set aside for this round, its
 * foundations kept). The kit is Tremor Raw, vendored in `components/tremor` on the DS tokens.
 *
 * One anatomy for every seat, the way analytics products are laid out:
 * 1. Key numbers as tabs over one large chart: each tile is the figure and its change, and
 *    choosing it puts its year on the chart below.
 * 2. The work queue: the seat's lists in an index with their counts, the chosen list as a
 *    table beside it.
 * 3. Analysis cards, two thirds and one third wide: the seat's own breakdowns.
 *
 * The previous dashboard stays at `/employee/dashboard-v3` for comparison.
 */

const NO_TARGET = () => null;

function useJudgmentTarget(court: CourtId): number | null {
  return React.useSyncExternalStore(
    (listener) => subscribeToJudgmentTarget(court, listener),
    () => judgmentTarget(court),
    NO_TARGET,
  );
}

const plural = (n: number, one: string, many: string) => `${formatCount(n)} ${n === 1 ? one : many}`;

/** The card every block sits on: the Overview panel's radius and padding. */
const CARD = "min-w-0 rounded-xl border bg-card shadow-xs";
const CARD_PAD = "p-4 sm:p-6";

/** The lists that already have a For you page of their own. */
const FOR_YOU_PAGE: Partial<Record<ListId, "reserved" | "undated" | "far" | "silent" | "unpaid" | "summons">> = {
  ready: "reserved",
  undated: "undated",
  far: "far",
  silent: "silent",
  unpaid: "unpaid",
  summons: "summons",
};

/* ------------------------------------------------------------------ page */

export function RoleDashboardScreen() {
  const docket = useCourtDocket();
  const role = useCourtRole();
  const { court } = useCourt();
  const seat = dashboardSeat(role);
  const seatName = courtRoleLabel(role, court);

  return (
    <TooltipProvider>
      <div className="flex min-w-0 flex-1 flex-col gap-6 p-4 sm:p-6 lg:p-8">
        <header className="flex min-w-0 flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-title font-semibold text-balance">Dashboard</h1>
            <p className="text-body-compact text-muted-foreground">
              {seatName} · {formatDay(docket.today)}
            </p>
          </div>
          <Button variant="outline" asChild>
            <Link href="/employee/dashboard-v3">Previous dashboard</Link>
          </Button>
        </header>

        {seat === null ? (
          <section aria-label={`Dashboard, ${seatName}`} className={cn(CARD, CARD_PAD)}>
            <Empty className="border-0 p-0 py-8">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <ConstructionIcon aria-hidden />
                </EmptyMedia>
                <EmptyTitle className="text-title-s font-semibold">Not built yet</EmptyTitle>
                <EmptyDescription className="text-body text-pretty">
                  The {seatName.toLowerCase()}&rsquo;s dashboard hasn&rsquo;t been built yet.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </section>
        ) : (
          <SeatDashboard key={seat} docket={docket} seat={seat} court={court} />
        )}
      </div>
    </TooltipProvider>
  );
}

function SeatDashboard({ docket, seat, court }: { docket: CourtDocket; seat: DashboardSeat; court: CourtId }) {
  const layout = SEAT_LAYOUT[seat];
  const target = useJudgmentTarget(court);
  const health = courtHealth(docket, target);

  return (
    <>
      <KeyNumbers stats={layout.health.map((id) => health[id])} target={target} />
      <WorkQueueCard docket={docket} seat={seat} />
      <Analysis docket={docket} seat={seat} court={court} health={health} />
    </>
  );
}

/* ------------------------------------------------------------ key numbers */

/** "1,234", "45%", "120 days". */
const figure = (stat: HealthStat, n: number) =>
  stat.unit === "%" ? `${formatCount(n)}%` : stat.unit === "days" ? dayCount(n) : formatCount(n);

/** A count read today is compared with last month's end; a monthly figure with the month before. */
function comparedWith(stat: HealthStat): string | null {
  const before = stat.seriesLabels[stat.seriesLabels.length - 2];
  if (before === undefined) return null;
  return stat.caption === "today" ? `vs end of ${before}` : `vs ${before}`;
}

/**
 * The change as a badge: green when it is good news, red when it is bad, grey when flat. The
 * arrow and the spoken word carry it too, so colour is never the only sign.
 */
function ChangeBadge({ stat }: { stat: HealthStat }) {
  if (stat.change === null) return null;
  if (stat.change === 0) return <Badge variant="neutral">No change</Badge>;
  const up = stat.change > 0;
  const worse = up !== (stat.better === "up");
  const amount = stat.unit === "%" ? `${formatCount(Math.abs(stat.change))} pts` : formatCount(Math.abs(stat.change));
  return (
    <Badge variant={worse ? "error" : "success"} className="tabular-nums">
      <span aria-hidden>{up ? "▲" : "▼"}</span>
      <span className="sr-only">{up ? "Up" : "Down"}</span>
      {amount}
      <span className="sr-only">{worse ? ", worse" : ", better"}</span>
    </Badge>
  );
}

/** The hero chart's points: "End of Nov" for a count read at a month's end. */
function heroData(stat: HealthStat) {
  const stock = stat.caption === "today";
  return stat.series.map((value, i) => {
    const label = stat.seriesLabels[i];
    return { month: stock && label !== "Today" ? `End of ${label}` : label, [stat.label]: value };
  });
}

/**
 * The seat's key numbers as tabs over one chart (the analytics overview pattern): each tile
 * is a figure and its change, the chosen tile's year fills the chart under the row.
 */
function KeyNumbers({ stats, target }: { stats: HealthStat[]; target: number | null }) {
  const [picked, setPicked] = React.useState<HealthId>(stats[0].id);
  const stat = stats.find((s) => s.id === picked) ?? stats[0];
  const values = stat.series;
  const hi = Math.max(...values);
  const lo = Math.min(...values);
  const stock = stat.caption === "today";
  const format = (n: number) => figure(stat, Math.round(n));

  return (
    <section aria-labelledby="dash-key" className={cn(CARD, "overflow-hidden")}>
      <h2 id="dash-key" className="sr-only">
        Key numbers
      </h2>
      <TabsPrimitive.Root value={stat.id} onValueChange={(v) => setPicked(v as HealthId)}>
        {/* Tiles divided by hairlines: the grid's gap shows the line colour behind them. An
            odd last tile takes its row on the two-column layouts. */}
        <TabsPrimitive.List
          aria-label="Key numbers"
          className={cn(
            "grid grid-cols-2 gap-px border-b bg-hairline max-lg:[&>*:last-child:nth-child(odd)]:col-span-2",
            stats.length === 5 ? "lg:grid-cols-5" : "lg:grid-cols-4",
          )}
        >
          {stats.map((s) => (
            <TabsPrimitive.Trigger
              key={s.id}
              value={s.id}
              className={cn(
                "group relative flex min-w-0 flex-col items-start gap-2 bg-card p-4 text-left outline-none lg:p-6",
                "hover:bg-accent focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                "data-[state=active]:bg-card",
              )}
            >
              <span
                aria-hidden
                className="absolute inset-x-0 top-0 h-0.5 bg-primary opacity-0 group-data-[state=active]:opacity-100"
              />
              <span className="text-body-compact font-medium text-muted-foreground group-data-[state=active]:text-foreground">
                {s.label}
              </span>
              <span className="flex flex-wrap items-baseline gap-x-1.5 tabular-nums">
                <span className="text-title font-semibold">
                  {s.unit === "days" ? formatCount(s.value) : figure(s, s.value)}
                </span>
                {s.unit === "days" ? <span className="text-body-compact text-muted-foreground">days</span> : null}
                {s.id === "judgments" && target !== null ? (
                  <span className="text-body-compact text-muted-foreground">of {formatCount(target)}</span>
                ) : null}
              </span>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {s.id === "judgments" ? (
                  <span className="text-caption text-muted-foreground">This month so far</span>
                ) : (
                  <>
                    <ChangeBadge stat={s} />
                    <span className="text-caption text-muted-foreground">{comparedWith(s)}</span>
                  </>
                )}
              </span>
            </TabsPrimitive.Trigger>
          ))}
        </TabsPrimitive.List>

        <TabsPrimitive.Content value={stat.id} className={cn(CARD_PAD, "flex flex-col gap-4 outline-none")}>
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-6 gap-y-2">
            <div className="flex min-w-0 flex-col gap-0.5">
              <h3 className="text-body font-semibold">{stat.label}, last 12 months</h3>
              <p className="text-body-compact text-muted-foreground">
                {stat.id === "judgments"
                  ? target === null
                    ? "Each month · no monthly target set"
                    : `Each month · target ${formatCount(target)} a month`
                  : stock
                    ? "At each month's end, and today"
                    : "Each month"}
              </p>
            </div>
            <dl className="flex gap-6 text-body-compact tabular-nums">
              <div className="flex flex-col">
                <dt className="text-muted-foreground">High</dt>
                <dd className="font-semibold">{format(hi)}</dd>
              </div>
              <div className="flex flex-col">
                <dt className="text-muted-foreground">Low</dt>
                <dd className="font-semibold">{format(lo)}</dd>
              </div>
            </dl>
          </div>
          {stat.id === "judgments" ? (
            <BarChart
              className="h-64"
              data={heroData(stat)}
              index="month"
              categories={[stat.label]}
              colors={["chart1"]}
              valueFormatter={format}
              showLegend={false}
              yAxisWidth={48}
            />
          ) : (
            <AreaChart
              className="h-64"
              data={heroData(stat)}
              index="month"
              categories={[stat.label]}
              colors={["chart1"]}
              valueFormatter={format}
              showLegend={false}
              allowDecimals={false}
              /* A count moves in hundreds, so its axis starts near its low; days and shares
                 start at zero, or a day's change would fill the chart. */
              autoMinValue={stat.unit === "cases"}
              yAxisWidth={stat.unit === "days" ? 64 : 48}
            />
          )}
        </TabsPrimitive.Content>
      </TabsPrimitive.Root>
    </section>
  );
}

/* ------------------------------------------------------------- work queue */

/** The worst case on a list, as the For you cards say it. */
function worstOf(list: DashList): string | null {
  if (!list.rows?.length) return null;
  const days = list.rows.map((r) => r.days);
  if (list.soonestFirst) return `${dayCount(Math.min(...days))} to the nearest hearing`;
  return `Longest ${dayCount(Math.max(...days))}`;
}

const REGISTERS = "registers";

type QueueItem = { id: string; title: string; count: number | null; fact?: string };

/**
 * The seat's lists as a work queue: every list in an index with its count and its worst case,
 * the chosen one in full beside it, opening on the first list with cases. A list with no cases
 * leaves the index (owner, 2026-11-17); a list DRISTI can't fill yet is named under it.
 */
function WorkQueueCard({ docket, seat }: { docket: CourtDocket; seat: DashboardSeat }) {
  const layout = SEAT_LAYOUT[seat];
  const lists = new Map(layout.groups.flatMap((g) => g.lists).map((id) => [id, dashList(id, docket)]));
  const groups = layout.groups
    .map((g) => ({
      title: g.title,
      items: [
        ...g.lists
          .map((id) => lists.get(id)!)
          .filter((l) => l.rows !== null && l.rows.length > 0)
          .map((l): QueueItem => ({ id: l.id, title: l.title, count: l.rows!.length, fact: worstOf(l) ?? undefined })),
        ...(g.tables ?? [])
          .filter((t) => t === "registers")
          .map((): QueueItem => ({ id: REGISTERS, title: "Registers, month by month", count: null, fact: "To check against the paper registers" })),
      ],
    }))
    .filter((g) => g.items.length > 0);
  const untracked = [...lists.values()].filter((l) => l.rows === null);
  const counted = [...lists.values()].filter((l) => l.rows?.length);
  const waiting = new Set(counted.flatMap((l) => l.rows!.map((r) => r.case.id))).size;
  const first = groups[0]?.items[0]?.id ?? null;
  const [picked, setPicked] = React.useState<string | null>(null);
  const value = picked && groups.some((g) => g.items.some((i) => i.id === picked)) ? picked : first;

  return (
    <section aria-labelledby="dash-queue" className={CARD}>
      <div className={cn(CARD_PAD, "flex min-w-0 flex-wrap items-end justify-between gap-x-6 gap-y-1 border-b pb-4 sm:pb-4")}>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="dash-queue" className="text-title-s font-semibold">
            {layout.listsTitle}
          </h2>
          <p className="text-body-compact text-muted-foreground tabular-nums">
            {counted.length
              ? `${plural(waiting, "case", "cases")} on ${plural(counted.length, "list", "lists")}`
              : "Nothing waiting"}
          </p>
        </div>
      </div>
      {value === null ? (
        <div className={CARD_PAD}>
          <NothingWaiting />
        </div>
      ) : (
        <TabsPrimitive.Root
          value={value}
          onValueChange={setPicked}
          orientation="vertical"
          className="grid min-w-0 grid-cols-[minmax(0,1fr)] lg:grid-cols-[18rem_minmax(0,1fr)]"
        >
          <div className="flex min-w-0 flex-col gap-4 border-b p-3 lg:border-r lg:border-b-0">
            {groups.map((g, gi) => (
              <div key={g.title ?? gi} className="flex min-w-0 flex-col gap-1">
                {g.title ? (
                  <p id={`dash-queue-group-${gi}`} className="px-3 pt-1 text-caption font-medium text-muted-foreground">
                    {g.title}
                  </p>
                ) : null}
                <TabsPrimitive.List
                  aria-label={g.title ?? layout.listsTitle}
                  className="flex min-w-0 flex-col gap-0.5"
                >
                  {g.items.map((item) => (
                    <TabsPrimitive.Trigger
                      key={item.id}
                      value={item.id}
                      className={cn(
                        "flex min-w-0 items-center justify-between gap-3 rounded-lg px-3 py-2 text-left outline-none",
                        "hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
                        "data-[state=active]:bg-brand-muted data-[state=active]:text-brand-muted-foreground",
                      )}
                    >
                      <span className="flex min-w-0 flex-col">
                        <span className="text-body-compact font-medium">{item.title}</span>
                        {item.fact ? (
                          <span className="text-caption text-muted-foreground tabular-nums">{item.fact}</span>
                        ) : null}
                      </span>
                      {item.count !== null ? (
                        <span className="shrink-0 rounded-full bg-surface-sunken px-2 py-0.5 text-caption font-semibold tabular-nums text-foreground">
                          {formatCount(item.count)}
                        </span>
                      ) : null}
                    </TabsPrimitive.Trigger>
                  ))}
                </TabsPrimitive.List>
              </div>
            ))}
            {untracked.length ? (
              <div className="flex flex-col gap-1 border-t px-3 pt-3">
                <p className="text-caption font-medium text-muted-foreground">Not recorded in DRISTI yet</p>
                <ul className="flex flex-col gap-0.5">
                  {untracked.map((l) => (
                    <li key={l.id} className="text-caption text-muted-foreground">
                      {l.title}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
          <TabsPrimitive.Content value={value} className={cn(CARD_PAD, "min-w-0 outline-none")}>
            {value === REGISTERS ? (
              <QueuePane id="dash-queue-registers" title="Registers, month by month" line="Read on today · to check against the paper registers">
                <RegistersTable docket={docket} labelledBy="dash-queue-registers" />
              </QueuePane>
            ) : (
              <QueueList key={value} list={lists.get(value as ListId)!} />
            )}
          </TabsPrimitive.Content>
        </TabsPrimitive.Root>
      )}
    </section>
  );
}

function QueuePane({ id, title, line, action, children }: { id: string; title: string; line: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-0.5">
          <h3 id={id} className="text-body font-semibold">
            {title}
          </h3>
          <p className="text-body-compact text-muted-foreground tabular-nums">{line}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Where a list's process type matters as much as its stage. */
const PROCESS_LISTS: ListId[] = ["unpaid", "undelivered"];

function QueueList({ list }: { list: DashList }) {
  const rows = list.rows ?? [];
  const forYou = FOR_YOU_PAGE[list.id];
  const [pageSize, setPageSize] = React.useState<HearingsPageSize>(PAGE_SIZE);
  const [page, setPage] = React.useState(1);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * pageSize;
  const pageRows = rows.slice(start, start + pageSize);
  /* A stage every row shares (reserved for judgment) says nothing per row, so it goes. */
  const oneStage = rows.length > 0 && rows.every((r) => r.case.stage === rows[0].case.stage);
  const lead: { header: string; cell: (r: ListRow) => string } | null = PROCESS_LISTS.includes(list.id)
    ? { header: "Process", cell: (r) => r.note ?? "–" }
    : oneStage
      ? null
      : { header: "Stage", cell: (r) => (r.case.stage ? stageByKey(r.case.stage).label : "–") };
  const most = Math.max(1, ...rows.map((r) => r.days));

  return (
    <QueuePane
      id={`dash-queue-${list.id}`}
      title={list.title}
      line={`${plural(rows.length, "case", "cases")} · ${list.rule}`}
      action={
        forYou ? (
          <Button asChild variant="ghost">
            <Link href={forYouListHref(forYou)}>
              Open as a page
              <ArrowRightIcon aria-hidden data-icon="inline-end" />
            </Link>
          </Button>
        ) : null
      }
    >
      <TableRoot>
        <Table aria-labelledby={`dash-queue-${list.id}`}>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Case</TableHeaderCell>
              {lead ? <TableHeaderCell>{lead.header}</TableHeaderCell> : null}
              <TableHeaderCell className="text-right">{list.daysLabel}</TableHeaderCell>
              <TableHeaderCell>Next hearing</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {pageRows.map((r) => (
              <TableRow key={r.key}>
                <TableCell className="min-w-48 max-w-96 whitespace-normal">
                  <span className="block font-medium text-foreground">{r.title}</span>
                  <span className="block text-caption text-muted-foreground tabular-nums">{r.caseNumber}</span>
                </TableCell>
                {lead ? <TableCell>{lead.cell(r)}</TableCell> : null}
                <TableCell className="text-right">
                  {/* The days with a small bar against the list's longest wait, so the long waits stand
                      out; a list read soonest first has no bar, as fewer days is the worse case. */}
                  <span className="inline-flex items-center justify-end gap-3 tabular-nums">
                    {list.soonestFirst ? null : (
                      <span aria-hidden className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-track sm:block">
                        <span className="block h-full rounded-full bg-chart-1" style={{ width: `${Math.max(4, (r.days / most) * 100)}%` }} />
                      </span>
                    )}
                    <span className="font-medium text-foreground">{dayCount(r.days)}</span>
                  </span>
                </TableCell>
                <TableCell className="tabular-nums">{r.case.nextHearing === null ? "–" : formatDay(r.case.nextHearing)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableRoot>
      {rows.length > PAGE_SIZE ? (
        <ListFooter
          id={`dash-queue-${list.id}-size`}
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
      ) : null}
    </QueuePane>
  );
}

const monthLong = (key: number) => `${monthShortLabel(key)} ${Math.floor(key / 12)}`;

function RegistersTable({ docket, labelledBy }: { docket: CourtDocket; labelledBy: string }) {
  const rows = recentRegisters(docket);
  const cols: [string, (r: (typeof rows)[number]) => number][] = [
    ["Judgments", (r) => r.judgments],
    ["ST disposed", (r) => r.stDisposed],
    ["CMP disposed", (r) => r.cmpDisposed],
    ["To LPR", (r) => r.toLongPending],
    ["ST pending", (r) => r.stPending],
    ["CMP pending", (r) => r.cmpPending],
  ];
  return (
    <TableRoot>
      <Table aria-labelledby={labelledBy} className="tabular-nums">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Month</TableHeaderCell>
            {cols.map(([name]) => (
              <TableHeaderCell key={name} className="text-right">
                {name}
              </TableHeaderCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.month}>
              <th scope="row" className="px-4 py-3 text-left text-body-compact font-medium whitespace-nowrap text-foreground">
                {monthLong(r.month)}
                {r.partial ? <span className="font-normal text-muted-foreground"> · so far</span> : null}
              </th>
              {cols.map(([name, get]) => (
                <TableCell key={name} className="text-right">
                  {formatCount(get(r))}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableRoot>
  );
}

/* --------------------------------------------------------------- analysis */

/** Cards that read wide take two of the grid's three columns. */
const WIDE: ExploreId[] = ["flow", "judgments", "processTrend"];

/** Each card's span; a last card left alone on its row takes the whole row. */
function rowSpans(ids: ExploreId[]): string[] {
  let used = 0;
  return ids.map((id, i) => {
    const w = WIDE.includes(id) ? 2 : 1;
    if (used + w > 3) used = 0;
    const alone = used === 0 && i === ids.length - 1;
    used = (used + w) % 3;
    return alone ? "lg:col-span-3" : w === 2 ? "lg:col-span-2" : "";
  });
}

function Analysis({
  docket,
  seat,
  court,
  health,
}: {
  docket: CourtDocket;
  seat: DashboardSeat;
  court: CourtId;
  health: Record<HealthId, HealthStat>;
}) {
  const ids = SEAT_LAYOUT[seat].explore;
  const spans = rowSpans(ids);
  return (
    <section aria-labelledby="dash-analysis" className="flex min-w-0 flex-col gap-4">
      <h2 id="dash-analysis" className="text-title-s font-semibold">
        Analysis
      </h2>
      <div className="grid min-w-0 gap-4 lg:grid-cols-3">
        {ids.map((id, i) => (
          <div key={id} className={cn("flex min-w-0 flex-col", spans[i])}>
            <AnalysisCard id={id} docket={docket} court={court} health={health} />
          </div>
        ))}
      </div>
    </section>
  );
}

function ChartCard({
  id,
  title,
  line,
  aside,
  children,
}: {
  id: string;
  title: string;
  line: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={cn(CARD, CARD_PAD, "flex h-full flex-col gap-4")}>
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 id={id} className="text-body font-semibold">
            {title}
          </h3>
          <p className="text-body-compact text-muted-foreground tabular-nums">{line}</p>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** One or two summary figures in a card's corner. */
function Totals({ items }: { items: [string, string][] }) {
  return (
    <dl className="flex gap-6 text-body-compact tabular-nums">
      {items.map(([label, value]) => (
        <div key={label} className="flex flex-col">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Two series side by side: teal and amber, the pair that stays apart for colour-blind readers. */
const PAIR: AvailableChartColorsKeys[] = ["chart1", "chart4"];

function AnalysisCard({
  id,
  docket,
  court,
  health,
}: {
  id: ExploreId;
  docket: CourtDocket;
  court: CourtId;
  health: Record<HealthId, HealthStat>;
}) {
  switch (id) {
    case "flow": {
      const months = filedAgainstClosed(docket);
      const filed = months.reduce((s, m) => s + (m.compare ?? 0), 0);
      const closed = months.reduce((s, m) => s + m.value, 0);
      return (
        <ChartCard
          id="dash-flow"
          title="Filed and closed"
          line="Each month, last 12 complete months"
          aside={
            <Totals
              items={[
                ["Filed", formatCount(filed)],
                ["Closed", formatCount(closed)],
              ]}
            />
          }
        >
          <BarChart
            className="h-72"
            data={months.map((m) => ({
              month: m.month === undefined ? m.label : monthLong(m.month),
              Filed: m.compare ?? 0,
              Closed: m.value,
            }))}
            index="month"
            categories={["Filed", "Closed"]}
            colors={PAIR}
            valueFormatter={formatCount}
            yAxisWidth={40}
            legendPosition="left"
            barCategoryGap="20%"
          />
        </ChartCard>
      );
    }
    case "stages": {
      const bars = stageCounts(docket);
      const total = bars.reduce((sum, b) => sum + b.value, 0);
      const unregistered = bars[0]?.value ?? 0;
      return (
        <ChartCard
          id="dash-stages"
          title="Pending by stage"
          line={`Today · ${formatCount(unregistered)} not yet on ST or CMP`}
          aside={<Totals items={[["Total", formatCount(total)]]} />}
        >
          <BarList data={bars.map((b) => ({ name: b.label, value: b.value }))} valueFormatter={formatCount} sortOrder="none" />
        </ChartCard>
      );
    }
    case "methods":
      return <EndedCard docket={docket} />;
    case "judgments":
      return <JudgmentsPanel docket={docket} court={court} />;
    case "gaps": {
      const bars = gapHistogram(docket, "all");
      const total = bars.reduce((s, b) => s + b.value, 0);
      return (
        <ChartCard
          id="dash-gaps"
          title="Days between hearings"
          line="Every gap on record"
          aside={
            <Totals
              items={[
                ["Median now", dayCount(health.hearingGap.value)],
                ["Gaps", formatCount(total)],
              ]}
            />
          }
        >
          <BarChart
            className="h-64"
            data={bars.map((b) => ({ days: b.short, Gaps: b.value }))}
            index="days"
            categories={["Gaps"]}
            colors={["chart1"]}
            valueFormatter={formatCount}
            showLegend={false}
            yAxisWidth={56}
            intervalType={0}
            xAxisLabel="Days between one hearing and the next"
          />
        </ChartCard>
      );
    }
    case "processTimes": {
      const rows = processTimes(docket);
      const issued = rows.reduce((s, r) => s + r.issued, 0);
      return (
        <ChartCard
          id="dash-process"
          title="Pay and deliver, by process"
          line="Average days, all process on record"
          aside={<Totals items={[["Issued", formatCount(issued)]]} />}
        >
          <BarChart
            className="h-72"
            layout="vertical"
            data={rows.map((r) => ({
              process: r.type,
              "To pay": Math.round(r.toPayment),
              "To deliver": Math.round(r.toDelivery),
            }))}
            index="process"
            categories={["To pay", "To deliver"]}
            colors={PAIR}
            valueFormatter={(n) => dayCount(n)}
            yAxisWidth={96}
            legendPosition="left"
          />
        </ChartCard>
      );
    }
    case "processTrend": {
      const pay = health.toPay;
      const deliver = health.toDeliver;
      return (
        <ChartCard
          id="dash-process-trend"
          title="Days to pay and to deliver"
          line="Average for process paid for or delivered in each month"
          aside={
            <Totals
              items={[
                [`To pay, ${pay.caption}`, dayCount(pay.value)],
                [`To deliver, ${deliver.caption}`, dayCount(deliver.value)],
              ]}
            />
          }
        >
          <AreaChart
            className="h-72"
            data={pay.series.map((v, i) => ({ month: pay.seriesLabels[i], "To pay": v, "To deliver": deliver.series[i] }))}
            index="month"
            categories={["To pay", "To deliver"]}
            colors={PAIR}
            valueFormatter={(n) => dayCount(Math.round(n))}
            fill="none"
            allowDecimals={false}
            yAxisWidth={64}
            legendPosition="left"
          />
        </ChartCard>
      );
    }
    default:
      return null;
  }
}

/* --------------------------------------------------------- how cases ended */

/** The last 12 complete months. */
function lastYear(docket: CourtDocket): Period {
  const now = monthKey(docket.today);
  return { from: Math.max(docket.start, monthStart(now - 12)), to: monthStart(now) - DAY_MS };
}

type EndedPart = "Convicted" | "Acquitted" | "Settled" | "Withdrawn" | "early" | "lpr";

/**
 * Six parts at most, so the bar stays readable: dismissed and returned fold together. Colours
 * in the order the validator passes for neighbours; long pending is grey, as it is not a
 * disposal.
 */
const ENDED: { key: EndedPart; name: string; color: AvailableChartColorsKeys }[] = [
  { key: "Convicted", name: "Convicted", color: "chart1" },
  { key: "Acquitted", name: "Acquitted", color: "chart4" },
  { key: "Settled", name: "Settled", color: "chart3" },
  { key: "Withdrawn", name: "Withdrawn", color: "chart5" },
  { key: "early", name: "Dismissed or returned", color: "chart2" },
  { key: "lpr", name: "Moved to long pending", color: "neutral" },
];

/**
 * How cases ended over the last year: the split as one thin bar, each part named beneath with
 * its count and share, and each count opening its cases.
 */
function EndedCard({ docket }: { docket: CourtDocket }) {
  const closed = closedCases(docket, lastYear(docket));
  const list = useCaseList<EndedPart>();
  const listId = "dash-ended-cases";
  const partOf = (r: (typeof closed)[number]): EndedPart =>
    r.outcome === "toLongPending"
      ? "lpr"
      : r.method === "Dismissed" || r.method === "Returned"
        ? "early"
        : (r.method as EndedPart);
  const rowsFor = (key: EndedPart) => closed.filter((r) => partOf(r) === key);
  const parts = ENDED.map((p) => ({ ...p, count: rowsFor(p.key).length }));
  const total = parts.reduce((s, p) => s + p.count, 0);
  const open = list.open;
  const openPart = parts.find((p) => p.key === open);
  const rows = open ? rowsFor(open) : [];
  const disposed = total - (parts.find((p) => p.key === "lpr")?.count ?? 0);

  return (
    <ChartCard id="dash-ended" title="How cases ended" line="Last 12 complete months" aside={<Totals items={[["Disposed", formatCount(disposed)]]} />}>
      <CategoryBar values={parts.map((p) => p.count)} colors={parts.map((p) => p.color)} showLabels={false} />
      <ul className="flex flex-col">
        {parts.map((p) => (
          <li key={p.key}>
            <button
              type="button"
              disabled={p.count === 0}
              aria-expanded={open === p.key}
              aria-controls={listId}
              onClick={(e) => list.toggle(p.key, e.currentTarget)}
              className={cn(
                "flex w-full min-w-0 items-center gap-3 rounded-md px-2 py-2 text-left text-body-compact outline-none",
                "hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:hover:bg-transparent",
                open === p.key && "bg-accent",
              )}
            >
              <span aria-hidden className={cn("size-2.5 shrink-0 rounded-sm", getColorClassName(p.color, "bg"))} />
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              <span className="font-semibold tabular-nums">{formatCount(p.count)}</span>
              <span className="w-10 text-right text-muted-foreground tabular-nums">
                {total ? `${Math.round((p.count / total) * 100)}%` : "–"}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div id={listId} className="min-w-0 empty:hidden">
        {openPart ? (
          <CaseListBox
            key={openPart.key}
            id={`dash-ended-${openPart.key}`}
            title={`${openPart.name} · last 12 months`}
            summary={plural(rows.length, "case", "cases")}
            rows={rows}
            daysHeader="Days from filing to closing"
            onClose={list.close}
          />
        ) : null}
      </div>
    </ChartCard>
  );
}
