"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronRightIcon, ConstructionIcon, PencilIcon } from "lucide-react";
import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from "recharts";

import { useCourt } from "@/components/court/court-provider";
import { CaseListBox, CountButton, SegmentBar, useCaseList } from "@/components/employee/court-dashboard-attention";
import { TargetDialog } from "@/components/employee/court-dashboard-for-you";
import { EndedTable, OverviewCard, type Opener } from "@/components/employee/court-dashboard-parts";
import type { EndedKey } from "@/components/employee/court-dashboard-parts";
import { DocketCaseList, useCourtDocket } from "@/components/employee/docket-table";
import { NothingWaiting } from "@/components/employee/for-you-lists";
import { useCourtRole } from "@/components/employee/use-court-role";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useIsMobile } from "@/hooks/use-mobile";
import type { CourtId } from "@/lib/court/profiles";
import { courtRoleLabel } from "@/lib/employee/content";
import { DAY_MS, monthKey, monthShortLabel, monthStart, UNCONTESTED, type CourtDocket, type DisposalMethod } from "@/lib/employee/court-docket";
import { closedCases, formatDay, periodReading, type Period } from "@/lib/employee/court-flow";
import { judgmentTarget, setJudgmentTarget, subscribeToJudgmentTarget } from "@/lib/employee/judgment-target";
import { formatCount } from "@/lib/employee/register-rows";
import {
  courtSummary,
  dashboardSeat,
  filedAgainstClosed,
  judgmentPace,
  railGroups,
  railItem,
  type CourtSummary,
  type DashboardSeat,
  type StripTile,
} from "@/lib/employee/role-dashboard";
import { cn } from "@/lib/utils";

/**
 * `/employee`: round 4, option E, "Command strip, then the court" (owner, 2026-12-16).
 *
 * 1. For you: the seat's lists as one strip of tiles. A tile is the list's name, its size,
 *    and the part that cannot wait in red, or its worst case when nothing is urgent. A list
 *    with a page of its own opens it; the others open their cases under the strip.
 * 2. The court: the shared numbers, the same for every seat: four cards, pending by stage,
 *    filed and closed, how cases ended, and time to disposal with the age of pending cases.
 *
 * Numbers tell the story: labels, a number, a like-for-like change and one fact; red only
 * when worse. The previous dashboard stays at `/employee/dashboard-v3`.
 */

/** A top-level block: a lifted card on the canvas. */
const PANEL = "flex min-w-0 flex-col gap-4 rounded-xl border border-hairline bg-card p-4 shadow-raised sm:p-6";
/** A sunken well inside a panel. */
const WELL = "flex min-w-0 flex-col gap-3 rounded-xl bg-surface-sunken p-4 sm:px-6";
const SUB = "text-body-compact text-muted-foreground tabular-nums";
const CAP = "text-caption text-muted-foreground tabular-nums";
const WORSE = "font-semibold text-destructive-ink";

/* ------------------------------------------------------------------ page */

export function CommandStripDashboard() {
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
            <p className={SUB}>
              {seatName} · {formatDay(docket.today)}
            </p>
          </div>
          <Button variant="outline" asChild>
            <Link href="/employee/dashboard-v3">Previous dashboard</Link>
          </Button>
        </header>

        {seat === null ? (
          <section aria-label={`Dashboard, ${seatName}`} className={PANEL}>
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
          /* The court in the main column, For you in a rail beside it from xl, held in view
             while the court scrolls. Stacked below that, For you comes first: on a small
             screen the seat's own work leads. */
          <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22.5rem)]">
            <ForYou
              key={seat}
              docket={docket}
              seat={seat}
              court={court}
              className="xl:sticky xl:top-6 xl:col-start-2 xl:row-start-1"
            />
            <TheCourt docket={docket} className="xl:col-start-1 xl:row-start-1" />
          </div>
        )}
      </div>
    </TooltipProvider>
  );
}

/* --------------------------------------------------------------- for you */

const NO_TARGET = () => null;

function useJudgmentTarget(court: CourtId): number | null {
  return React.useSyncExternalStore(
    (listener) => subscribeToJudgmentTarget(court, listener),
    () => judgmentTarget(court),
    NO_TARGET,
  );
}

/** A row in the rail: the whole row is the control, at least 40px tall. */
const RAIL_ROW =
  "flex min-h-10 w-full min-w-0 items-center justify-between gap-4 rounded-lg px-3 py-2.5 text-left outline-none hover:bg-surface-sunken focus-visible:ring-3 focus-visible:ring-focus-ring";

/**
 * The seat's own lists, grouped by what the seat does about them, each a row: name, what in
 * it is urgent (red) and its worst case, and its size. A list with a page opens the page;
 * the others open their cases in a sheet, as a case table does not fit the rail. The
 * magistrate's judgments against the target close the rail, Reserved for judgment under
 * them.
 */
function ForYou({ docket, seat, court, className }: { docket: CourtDocket; seat: DashboardSeat; court: CourtId; className?: string }) {
  const groups = railGroups(seat, docket);
  const ready = seat === "magistrate" ? railItem("ready", docket) : null;
  const all = [...groups.flatMap((g) => g.items), ...(ready ? [ready] : [])];
  const cases = all.reduce((sum, t) => sum + t.rows.length, 0);
  const urgent = all.reduce((sum, t) => sum + (t.urgent?.count ?? 0), 0);
  const [open, setOpen] = React.useState<StripTile | null>(null);
  /* The sheet has no trigger of its own, so focus goes back by hand to the row that opened it. */
  const trigger = React.useRef<HTMLElement | null>(null);
  const openList = (tile: StripTile, from: HTMLElement) => {
    trigger.current = from;
    setOpen(tile);
  };

  return (
    <section aria-labelledby="you-rail" className={cn(PANEL, className)}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 id="you-rail" className="text-title-s font-semibold">
          For you
        </h2>
        {all.length ? (
          <p className={SUB}>
            {all.length === 1 ? "1 list" : `${all.length} lists`} · {formatCount(cases)} {cases === 1 ? "case" : "cases"}
            {urgent ? (
              <>
                {" · "}
                <span className={WORSE}>{formatCount(urgent)} urgent</span>
              </>
            ) : null}
          </p>
        ) : null}
      </div>

      {groups.map((g) => (
        <section key={g.title} aria-labelledby={`you-rail-${g.title}`} className="flex min-w-0 flex-col gap-1">
          <h3 id={`you-rail-${g.title}`} className="border-b border-hairline px-3 pb-2 text-caption font-medium text-muted-foreground">
            {g.title}
          </h3>
          <ul className="flex min-w-0 flex-col">
            {g.items.map((t) => (
              <li key={t.list.id}>
                <RailRow tile={t} onOpen={openList} />
              </li>
            ))}
          </ul>
        </section>
      ))}

      {seat === "magistrate" ? (
        <Judgments docket={docket} court={court} ready={ready} onOpen={openList} />
      ) : all.length ? null : (
        <NothingWaiting />
      )}

      <Sheet open={open !== null} onOpenChange={(next) => (next ? null : setOpen(null))}>
        {open ? (
          <SheetContent
            side="right"
            /* The sheet's own width rules are keyed on its side, so the case table's width is set
               the same way to win over them. */
            className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-3xl"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              trigger.current?.focus();
            }}
          >
            <SheetHeader className="pr-12">
              <SheetTitle className="text-title-s font-semibold">{open.list.title}</SheetTitle>
              <SheetDescription className="text-body-compact tabular-nums">
                {formatCount(open.rows.length)} {open.rows.length === 1 ? "case" : "cases"} · {open.list.rule}
              </SheetDescription>
            </SheetHeader>
            <div className="min-w-0 px-4 pb-4">
              <DocketCaseList id={`you-rail-${open.list.id}`} caption={open.list.title} rows={open.rows} daysHeader={open.list.daysLabel} />
            </div>
          </SheetContent>
        ) : null}
      </Sheet>
    </section>
  );
}

/** One list: a link to its page where it has one, otherwise a button that opens its cases. */
function RailRow({ tile, onOpen }: { tile: StripTile; onOpen: (tile: StripTile, from: HTMLElement) => void }) {
  const body = (
    <>
      <span className="flex min-w-0 flex-col">
        <span className="text-body-compact font-medium">{tile.list.title}</span>
        {tile.urgent ? <span className={cn("text-caption tabular-nums", WORSE)}>{tile.urgent.label}</span> : null}
        <span className={CAP}>{tile.worst}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1 text-title-s font-semibold tabular-nums">
        {formatCount(tile.rows.length)}
        <ChevronRightIcon aria-hidden className="size-4 text-muted-foreground" />
      </span>
    </>
  );
  if (tile.list.href) {
    return (
      <Link href={tile.list.href} className={RAIL_ROW}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" aria-haspopup="dialog" onClick={(e) => onOpen(tile, e.currentTarget)} className={RAIL_ROW}>
      {body}
    </button>
  );
}

/**
 * The magistrate's judgments this month against their own target, where it is set, with
 * Reserved for judgment under them: delivering those is how the count goes up.
 */
function Judgments({
  docket,
  court,
  ready,
  onOpen,
}: {
  docket: CourtDocket;
  court: CourtId;
  ready: StripTile | null;
  onOpen: (tile: StripTile, from: HTMLElement) => void;
}) {
  const target = useJudgmentTarget(court);
  const [editing, setEditing] = React.useState(false);
  const { now, pace, lastMonth } = judgmentPace(docket);
  const lastName = monthShortLabel(monthKey(docket.today) - 1);

  return (
    <section aria-labelledby="you-judgments" className={WELL}>
      <h3 id="you-judgments" className="text-body-compact font-medium">
        {target === null ? "Judgments this month" : "Judgments against your target"}
      </h3>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-title-l font-semibold tabular-nums">{formatCount(now)}</span>
        {target !== null ? (
          <>
            <span className="text-body text-muted-foreground tabular-nums">of {formatCount(target)}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-haspopup="dialog"
              aria-label={`Change the target, ${formatCount(target)} a month`}
              onClick={() => setEditing(true)}
              className="self-center text-muted-foreground"
            >
              <PencilIcon aria-hidden />
            </Button>
          </>
        ) : (
          <Button type="button" variant="link" aria-haspopup="dialog" onClick={() => setEditing(true)} className="h-auto self-center px-0 text-body-compact">
            Set a target
          </Button>
        )}
      </p>
      {target !== null ? (
        <Progress
          value={Math.min(100, (now / target) * 100)}
          aria-label={`${formatCount(now)} of ${formatCount(target)} judgments this month`}
        />
      ) : null}
      <p className={SUB}>
        <span className="font-semibold text-foreground">{formatCount(pace)}</span> at this pace · {lastName} {formatCount(lastMonth)}
      </p>
      {ready ? (
        <div className="-mx-3 border-t border-hairline pt-2">
          <RailRow tile={ready} onOpen={onOpen} />
        </div>
      ) : null}
      {editing ? (
        <TargetDialog open onOpenChange={setEditing} current={target} onSave={(value) => setJudgmentTarget(court, value)} />
      ) : null}
    </section>
  );
}

/* -------------------------------------------------------------- the court */

/** The last 12 complete months. */
function lastYear(docket: CourtDocket): Period {
  const now = monthKey(docket.today);
  return { from: Math.max(docket.start, monthStart(now - 12)), to: monthStart(now) - DAY_MS };
}

/**
 * The court reads its own width (a container), not the window's: beside the rail it is
 * narrower than the page, so its cards and charts pair up only once there is room.
 */
function TheCourt({ docket, className }: { docket: CourtDocket; className?: string }) {
  const s = courtSummary(docket);
  return (
    <section aria-labelledby="the-court" className={cn(PANEL, "@container", className)}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 id="the-court" className="text-title-s font-semibold">
          The court
        </h2>
        <p className={SUB}>Same for every court user</p>
      </div>
      <CourtCards s={s} />
      <div className="grid min-w-0 gap-3 @4xl:grid-cols-2">
        <StageWell s={s} />
        <FlowWell docket={docket} s={s} />
      </div>
      <div className="grid min-w-0 items-start gap-3 @4xl:grid-cols-2">
        <EndedWell docket={docket} />
        <TimeWell s={s} />
      </div>
    </section>
  );
}

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

/** A change line: the amount, red and spoken as worse only when it is. */
function Change({ amount, text, worse }: { amount: string; text: string; worse: boolean }) {
  return (
    <p className={SUB}>
      <span className={worse ? WORSE : "font-semibold text-foreground"}>
        {amount}
        {worse ? <span className="sr-only">, worse</span> : null}
      </span>{" "}
      {text}
    </p>
  );
}

const figure = (text: string) => <span className="inline-flex min-h-10 items-center text-title-l font-semibold tabular-nums">{text}</span>;

function CourtCards({ s }: { s: CourtSummary }) {
  const { pending, year, medianDays } = s;
  const change = pending.change ?? 0;
  const gap = year.filed - year.closed;
  return (
    <div className="grid min-w-0 grid-cols-2 gap-3 @5xl:grid-cols-4">
      <OverviewCard
        label="Pending"
        count={
          <div className="flex w-full items-end justify-between gap-3">
            {figure(formatCount(pending.value))}
            <Sparkline values={pending.series} worse={change > 0} />
          </div>
        }
        change={
          <Change amount={change > 0 ? `+${formatCount(change)}` : change < 0 ? `−${formatCount(-change)}` : "No change"} text={`since ${pending.since}`} worse={change > 0} />
        }
        fact={`ST ${formatCount(pending.st)} · CMP ${formatCount(pending.cmp)}`}
      />
      <OverviewCard
        label="Closed per 100 filed"
        count={figure(formatCount(pct(year.closed, year.filed)))}
        change={
          gap > 0 ? (
            <Change amount={`+${formatCount(gap)}`} text="more filed than closed" worse />
          ) : (
            <Change amount={formatCount(-gap)} text="more closed than filed" worse={false} />
          )
        }
        fact={`12 months: ${formatCount(year.closed)} of ${formatCount(year.filed)}`}
      />
      <OverviewCard
        label="Median days to disposal"
        count={figure(formatCount(medianDays.all))}
        change={<Change amount={formatCount(medianDays.contested)} text="contested" worse={false} />}
        fact={`Uncontested ${formatCount(medianDays.uncontested)} · 12 months`}
      />
      <OverviewCard
        label="Contested"
        count={figure(`${pct(year.contested, year.disposed)}%`)}
        change={<Change amount={formatCount(year.contested)} text="judgments" worse={false} />}
        fact={`Uncontested ${formatCount(year.uncontested)} · 12 months`}
      />
    </div>
  );
}

/** A year of points as a line, the last point marked: hidden on phones, where it would crowd the number. */
function Sparkline({ values, worse }: { values: number[]; worse: boolean }) {
  if (values.length < 2) return null;
  const w = 96;
  const h = 32;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const points = values.map((v, i) => [3 + (i * (w - 6)) / (values.length - 1), h - 4 - ((v - lo) / span) * (h - 8)] as const);
  const [lx, ly] = points[points.length - 1];
  return (
    <svg aria-hidden width={w} height={h} viewBox={`0 0 ${w} ${h}`} className={cn("shrink-0 max-sm:hidden", worse ? "text-destructive" : "text-muted-foreground")}>
      <polyline points={points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r={3} fill="currentColor" />
    </svg>
  );
}

function Key({ items }: { items: { name: string; className: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {items.map((k) => (
        <li key={k.name} className={cn("inline-flex items-center gap-1.5", CAP)}>
          <span aria-hidden className={cn("inline-block size-2.5 rounded-xs", k.className)} />
          {k.name}
        </li>
      ))}
    </ul>
  );
}

/** Short stage names where six bars share a phone's width. */
const SHORT_STAGE: Record<string, string> = { Registration: "Regn", Cognizance: "Cogn", Appearance: "Appear", Judgement: "Judgt" };

function StageWell({ s }: { s: CourtSummary }) {
  const narrow = useIsMobile();
  const data = s.stages.map((st) => ({ ...st, total: st.within + st.past, shown: formatCount(st.within + st.past), short: SHORT_STAGE[st.label] ?? st.label }));
  const total = data.reduce((sum, d) => sum + d.total, 0);
  const config = {
    within: { label: "Within limit", color: "var(--color-chart-1)" },
    past: { label: "Past limit", color: "var(--color-destructive)" },
  } satisfies ChartConfig;
  const title = "Pending by stage";
  return (
    <section aria-labelledby="court-stages" className={WELL}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 id="court-stages" className="text-body-compact font-medium">
          {title}
        </h3>
        <Key items={[{ name: "Within limit", className: "bg-chart-1" }, { name: "Past limit", className: "bg-destructive" }]} />
      </div>
      <p className={CAP}>
        <span className="font-semibold text-foreground">{formatCount(total)}</span> in a stage ·{" "}
        <span className={WORSE}>{formatCount(s.pastLimit)} past a stage&rsquo;s limit</span>
      </p>
      <ChartContainer config={config} className="aspect-auto h-56 w-full">
        <BarChart accessibilityLayer title={title} data={data} margin={{ top: 20, right: 0, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey={narrow ? "short" : "label"} tickLine={false} axisLine={false} tickMargin={8} interval={0} />
          <YAxis width={40} tickLine={false} axisLine={false} allowDecimals={false} tickFormatter={(v: number) => formatCount(v)} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
          <Bar dataKey="within" stackId="stage" fill="var(--color-within)" maxBarSize={56} isAnimationActive={false} />
          <Bar dataKey="past" stackId="stage" fill="var(--color-past)" radius={[4, 4, 0, 0]} maxBarSize={56} isAnimationActive={false}>
            <LabelList dataKey="shown" position="top" offset={6} className="fill-foreground font-semibold tabular-nums" />
          </Bar>
        </BarChart>
      </ChartContainer>
      <HiddenTable
        caption={title}
        head={["Stage", "Within limit", "Past limit"]}
        rows={data.map((d) => [d.label, formatCount(d.within), formatCount(d.past)])}
      />
    </section>
  );
}

function FlowWell({ docket, s }: { docket: CourtDocket; s: CourtSummary }) {
  const points = filedAgainstClosed(docket);
  const narrow = useIsMobile();
  const data = points.map((p) => ({
    label: p.label,
    filed: p.compare ?? 0,
    closed: p.value,
  }));
  const config = {
    filed: { label: "Filed", color: "var(--color-chart-4)" },
    closed: { label: "Closed", color: "var(--color-chart-1)" },
  } satisfies ChartConfig;
  const gap = s.year.filed - s.year.closed;
  const title = "Filed and closed";
  return (
    <section aria-labelledby="court-flow" className={WELL}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 id="court-flow" className="text-body-compact font-medium">
          {title}
        </h3>
        <Key items={[{ name: "Filed", className: "bg-chart-4" }, { name: "Closed", className: "bg-chart-1" }]} />
      </div>
      <p className={CAP}>
        12 months: <span className="font-semibold text-foreground">{formatCount(s.year.filed)}</span> filed ·{" "}
        <span className="font-semibold text-foreground">{formatCount(s.year.closed)}</span> closed
        {gap > 0 ? (
          <>
            {" · "}
            <span className={WORSE}>+{formatCount(gap)} pending</span>
          </>
        ) : null}
      </p>
      <ChartContainer config={config} className="aspect-auto h-56 w-full">
        <BarChart accessibilityLayer title={title} data={data} barGap={2} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} interval={narrow ? 1 : 0} />
          <YAxis width={40} tickLine={false} axisLine={false} allowDecimals={false} tickFormatter={(v: number) => formatCount(v)} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
          {/* Twenty-four bars carry no numbers of their own: the line above gives the
              year's totals, the tooltip and the hidden table each month's. */}
          <Bar dataKey="filed" fill="var(--color-filed)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="closed" fill="var(--color-closed)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
      <HiddenTable
        caption={`${title}, month by month`}
        head={["Month", "Filed", "Closed"]}
        rows={points.map((p) => [p.label, formatCount(p.compare ?? 0), formatCount(p.value)])}
      />
    </section>
  );
}

/** The chart's numbers for a screen reader: hidden on a wrapper, so it never widens the page. */
function HiddenTable({ caption, head, rows }: { caption: string; head: string[]; rows: string[][] }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([first, ...rest]) => (
            <tr key={first}>
              <th scope="row">{first}</th>
              {rest.map((cell, i) => (
                <td key={i}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** How cases ended over the last 12 months: the Overview's table, each count opening its cases. */
function EndedWell({ docket }: { docket: CourtDocket }) {
  const period = lastYear(docket);
  const reading = periodReading(period, docket, "none");
  const closed = closedCases(docket, period);
  const list = useCaseList<EndedKey>();
  const region = "court-ended-cases";
  const contested = (r: (typeof closed)[number]) => !UNCONTESTED.has(r.method as DisposalMethod);
  const disposed = closed.filter((r) => r.outcome !== "toLongPending");
  const rowsFor = (key: EndedKey) =>
    key === "toLongPending"
      ? closed.filter((r) => r.outcome === "toLongPending")
      : key === "contested"
        ? disposed.filter(contested)
        : key === "uncontested"
          ? disposed.filter((r) => !contested(r))
          : disposed.filter((r) => `method-${r.method}` === key);
  const opener = (key: EndedKey): Opener => ({ expanded: list.open === key, controls: region, onOpen: (from) => list.toggle(key, from) });
  const name = (key: EndedKey) =>
    key === "toLongPending" ? "Moved to the long pending register" : key === "contested" ? "Contested" : key === "uncontested" ? "Uncontested" : key.slice("method-".length);
  const rows = list.open ? rowsFor(list.open) : [];

  return (
    <section aria-labelledby="court-ended" className={WELL}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="court-ended" className="text-body-compact font-medium">
          How cases ended
        </h3>
        <p className={CAP}>12 months</p>
      </div>
      <div className="min-w-0 overflow-x-auto rounded-lg bg-card px-2">
        <EndedTable docket={docket} reading={reading} baseline={null} opener={opener} labelledBy="court-ended" />
      </div>
      <div id={region} className="min-w-0 empty:hidden">
        {list.open ? (
          <CaseListBox
            key={list.open}
            id={`court-ended-${list.open}`}
            title={`${name(list.open)} · 12 months`}
            summary={`${formatCount(rows.length)} ${rows.length === 1 ? "case" : "cases"}`}
            rows={rows}
            daysHeader="Days from filing to closing"
            onClose={list.close}
          />
        ) : null}
      </div>
    </section>
  );
}

type AgeKey = "young" | "middle" | "old";

/** Median days to disposal, then the age of the cases still pending. */
function TimeWell({ s }: { s: CourtSummary }) {
  const list = useCaseList<AgeKey>();
  const region = "court-age-cases";
  const ages: { key: AgeKey; name: string; value: number; className: string }[] = [
    { key: "young", name: "Up to 3 months", value: s.ages.young.length, className: "bg-chart-1" },
    { key: "middle", name: "3–6 months", value: s.ages.middle.length, className: "bg-chart-4" },
    { key: "old", name: "Over 6 months", value: s.ages.old.length, className: "bg-destructive" },
  ];
  const medians = [
    { name: "All disposed", days: s.medianDays.all, cases: s.year.disposed },
    { name: "Contested", days: s.medianDays.contested, cases: s.year.contested },
    { name: "Uncontested", days: s.medianDays.uncontested, cases: s.year.uncontested },
  ];
  const open = ages.find((a) => a.key === list.open);

  return (
    <section aria-labelledby="court-time" className={WELL}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="court-time" className="text-body-compact font-medium">
          Time to disposal
        </h3>
        <p className={CAP}>Median, 12 months</p>
      </div>
      <dl className="grid grid-cols-3 gap-4">
        {medians.map((m, i) => (
          <div key={m.name} className={cn("flex min-w-0 flex-col gap-0.5", i && "border-l border-hairline pl-4")}>
            <dt className="text-body-compact font-medium">{m.name}</dt>
            <dd className="text-title-l font-semibold tabular-nums">{formatCount(m.days)}</dd>
            <dd className={CAP}>days · {formatCount(m.cases)} cases</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-2 border-t border-hairline pt-3">
        <h4 className="text-body-compact font-medium">Age of pending cases</h4>
        {/* The bar only tells its values; the counts beside the key open the cases. */}
        <SegmentBar
          label="Age of pending cases"
          className="h-3 overflow-hidden rounded-full"
          segments={ages.map((a) => ({ key: a.key, value: a.value, className: a.className, tip: `${a.name}: ${formatCount(a.value)} cases` }))}
        />
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {ages.map((a) => (
            <li key={a.key} className={cn("inline-flex items-center gap-1.5", CAP)}>
              <span aria-hidden className={cn("inline-block size-2.5 rounded-xs", a.className)} />
              {a.name} ·
              <CountButton
                name={`pending ${a.name.toLowerCase()}`}
                expanded={list.open === a.key}
                controls={region}
                onOpen={(from) => list.toggle(a.key, from)}
                className="font-semibold"
              >
                {formatCount(a.value)}
              </CountButton>
            </li>
          ))}
        </ul>
      </div>
      <div id={region} className="min-w-0 empty:hidden">
        {open ? (
          <CaseListBox
            key={open.key}
            id={`court-age-${open.key}`}
            title={`Pending ${open.name.toLowerCase()}`}
            summary={`${formatCount(open.value)} ${open.value === 1 ? "case" : "cases"} · oldest first`}
            rows={s.ages[open.key]}
            daysHeader="Days since filing"
            onClose={list.close}
          />
        ) : null}
      </div>
    </section>
  );
}
