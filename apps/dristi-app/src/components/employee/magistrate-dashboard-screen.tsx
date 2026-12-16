"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRightIcon, ConstructionIcon, PencilIcon } from "lucide-react";

import { useCourt } from "@/components/court/court-provider";
import { DashboardDate } from "@/components/employee/dashboard-date";
import { CountBarChart, type CountBar } from "@/components/employee/count-bar-chart";
import { TargetDialog } from "@/components/employee/court-dashboard-for-you";
import { CaseListBox, CountButton, useCaseList } from "@/components/employee/court-dashboard-attention";
import { CourtTrends } from "@/components/employee/court-trends";
import { useCourtDocket } from "@/components/employee/docket-table";
import { CountTile, NothingWaiting } from "@/components/employee/for-you-lists";
import { NotBuiltDialog } from "@/components/employee/not-built-dialog";
import { useCourtRole } from "@/components/employee/use-court-role";
import { TABLE_CELL, TABLE_CELL_DENSE, TABLE_HEAD, TABLE_HEAD_ROW, tableBodyClass, tableRowClass } from "@/components/chrome/table-plate";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CourtId } from "@/lib/court/profiles";
import { courtRoleLabel } from "@/lib/employee/content";
import { monthShortLabel, stageByKey, type CourtDocket } from "@/lib/employee/court-docket";
import { formatDay } from "@/lib/employee/court-flow";
import { judgmentTarget, setJudgmentTarget, subscribeToJudgmentTarget } from "@/lib/employee/judgment-target";
import {
  endings,
  judgmentYear,
  daysToHearing,
  HEARING_SOON_DAYS,
  needsCards,
  stageSpread,
  type EndingGroup,
  type EndingKey,
  type NeedsCard,
  type NeedsRow,
} from "@/lib/employee/magistrate-dashboard";
import { formatCount } from "@/lib/employee/register-rows";
import { dashboardSeat, judgmentPace } from "@/lib/employee/role-dashboard";
import { rowActivation, rowOpener, rowOpenerClass } from "@/lib/employee/row-activation";
import { cn } from "@/lib/utils";

/**
 * `/employee/dashboard-v5`: the magistrate's dashboard, version 1 (problem statement doc,
 * Version 1 tab, owner 2026-12-16). How the court is doing, read against its own year:
 * Trends (seven measures, owner 2026-12-16), the stages against their limits, and how
 * cases end.
 * Then Needs you: the magistrate's lists and the CMO's process to chase, as the CMO works
 * on the magistrate's seat.
 *
 * Numbers carry the story; words are labels and short facts.
 */

/** A top-level block: a lifted card on the canvas. */
const PANEL = "flex min-w-0 flex-col gap-4 rounded-xl border border-hairline bg-card p-4 shadow-raised sm:p-6";
/** A card in a grid. */
const CARD = "flex min-w-0 flex-col gap-3 rounded-xl border border-hairline bg-card p-4 shadow-raised sm:p-6";
const SUB = "text-body-compact text-muted-foreground tabular-nums";
const CAP = "text-caption text-muted-foreground tabular-nums";

type View = "needs" | "court";

export function MagistrateDashboardScreen() {
  const docket = useCourtDocket();
  const role = useCourtRole();
  const { court } = useCourt();
  const seatName = courtRoleLabel(role, court);
  /* Opens on Needs you every time (owner, 2026-12-16): the CMO works this seat daily, and the
     court's numbers move over months. Every link away is from Needs you, so coming back to
     it needs no memory of the tab. */
  const [view, setView] = React.useState<View>("needs");
  const waiting = needsCards(docket).reduce((sum, card) => sum + card.rows.length, 0);

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-8 p-4 sm:p-6 lg:p-8">
      <header className="flex min-w-0 items-start">
        <DashboardDate today={docket.today} />
        <div className="flex min-w-0 flex-col gap-1 lg:mt-8 lg:pl-6">
          <h1 className="text-title font-semibold text-balance">Dashboard</h1>
          <p className={SUB}>
            {seatName}
            {/* The big date says it on a desktop; screen readers still hear it here. */}
            <span className="lg:sr-only"> · {formatDay(docket.today)}</span>
          </p>
        </div>
      </header>

      {dashboardSeat(role) !== "magistrate" ? (
        <section aria-label={`Dashboard, ${seatName}`} className={PANEL}>
          <Empty className="border-0 p-0 py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ConstructionIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle className="text-title-s font-semibold">Magistrate only</EmptyTitle>
              <EmptyDescription className="text-body text-pretty">
                This version is built for the magistrate&rsquo;s seat.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </section>
      ) : (
        /* A line tab list, as the court's other dashboard and queues draw theirs. Only Needs
           you carries a count, because counts mean work. */
        <Tabs value={view} onValueChange={(next) => setView(next as View)} className="flex min-w-0 flex-col gap-6">
          <div className="overflow-x-auto border-b border-hairline [scrollbar-width:none]">
            <TabsList variant="line" aria-label="Dashboard views" className="h-10 w-max min-w-full justify-start rounded-none">
              <TabsTrigger value="needs" className="h-10 flex-none gap-2 text-body-compact">
                Needs you
                {waiting ? (
                  <span className="font-normal tabular-nums">
                    {formatCount(waiting)}
                    <span className="sr-only"> {waiting === 1 ? "case" : "cases"}</span>
                  </span>
                ) : null}
              </TabsTrigger>
              <TabsTrigger value="court" className="h-10 flex-none gap-2 text-body-compact">
                The court
              </TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="needs" className="min-w-0 outline-none">
            {view !== "needs" ? null : <NeedsYou docket={docket} court={court} />}
          </TabsContent>
          <TabsContent value="court" className="min-w-0 outline-none">
            {view !== "court" ? null : (
              <section aria-labelledby="court-doing" className="flex min-w-0 flex-col gap-4">
                <h2 id="court-doing" className="sr-only">
                  How the court is doing
                </h2>
                <CourtTrends docket={docket} />
                <Stages docket={docket} />
                <Endings docket={docket} />
              </section>
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ stages */

/** A count of days: "150 d" on screen, "150 days" to a screen reader. */
function Days({ n }: { n: number }) {
  return (
    <>
      {formatCount(n)}
      <span aria-hidden> d</span>
      <span className="sr-only"> {n === 1 ? "day" : "days"}</span>
    </>
  );
}

/**
 * Each stage against its limit, as a table (owner, 2026-12-17: option 5 of the stages
 * canvas). Numbers first: the cases in the stage, their median days, the limit, how many
 * are past it and what share that is, and the case that has waited longest.
 */
function Stages({ docket }: { docket: CourtDocket }) {
  const rows = stageSpread(docket);
  const total = rows.reduce((sum, r) => sum + r.cases, 0);
  const past = rows.reduce((sum, r) => sum + r.past, 0);
  const share = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);
  const title = "Stages against their limits";
  const NUM = cn(TABLE_CELL, TABLE_CELL_DENSE, "text-right whitespace-nowrap tabular-nums");

  return (
    <section aria-labelledby="court-stages" className={PANEL}>
      <div className="flex min-w-0 flex-col gap-1">
        <h3 id="court-stages" className="text-body font-semibold">
          {title}
        </h3>
        <p className={SUB}>
          <span className="font-semibold text-destructive-ink">{formatCount(past)}</span>
          {` of ${formatCount(total)} pending cases past their stage’s limit`}
        </p>
      </div>
      <Table className="w-full border-separate border-spacing-0 text-body-compact">
        <caption className="sr-only">{title}</caption>
        <TableHeader>
          <TableRow className={TABLE_HEAD_ROW}>
            <TableHead className={TABLE_HEAD}>Stage</TableHead>
            <TableHead className={cn(TABLE_HEAD, "text-right")}>Cases</TableHead>
            <TableHead className={cn(TABLE_HEAD, "text-right")}>Median days</TableHead>
            <TableHead className={cn(TABLE_HEAD, "text-right")}>Limit</TableHead>
            <TableHead className={cn(TABLE_HEAD, "text-right")}>Past the limit</TableHead>
            <TableHead className={cn(TABLE_HEAD, "w-1/4")}>Share past</TableHead>
            <TableHead className={TABLE_HEAD}>Longest wait</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className={tableBodyClass({ hover: false })}>
          {rows.map((r) => {
            const pct = share(r.past, r.cases);
            return (
              <TableRow key={r.key} className={tableRowClass({ hover: false })}>
                <TableCell className={cn(TABLE_CELL, TABLE_CELL_DENSE, "font-medium")}>{r.label}</TableCell>
                <TableCell className={NUM}>{formatCount(r.cases)}</TableCell>
                <TableCell className={NUM}>{r.cases ? formatCount(r.median) : "–"}</TableCell>
                <TableCell className={NUM}>
                  <Days n={r.limit} />
                </TableCell>
                <TableCell className={cn(NUM, "font-semibold", r.past && "text-destructive-ink")}>{formatCount(r.past)}</TableCell>
                <TableCell className={cn(TABLE_CELL, TABLE_CELL_DENSE)}>
                  {r.cases ? (
                    <span className="flex min-w-0 items-center gap-2">
                      {/* The track is the stage's cases, so the bar is the share itself. */}
                      <span aria-hidden className="h-2.5 min-w-24 flex-1 overflow-hidden rounded-full bg-surface-sunken">
                        <span className="block h-full rounded-full bg-destructive" style={{ width: `${pct}%` }} />
                      </span>
                      <span className="w-12 text-right tabular-nums">{pct}%</span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">–</span>
                  )}
                </TableCell>
                <TableCell className={cn(TABLE_CELL, TABLE_CELL_DENSE, "whitespace-nowrap tabular-nums")}>
                  {r.longest ? (
                    <>
                      <span className="font-semibold">
                        <Days n={r.longest.days} />
                      </span>
                      <span className="text-muted-foreground"> · {r.longest.caseNumber}</span>
                    </>
                  ) : (
                    <span className="text-muted-foreground">–</span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
          <TableRow className={tableRowClass({ hover: false })}>
            <TableCell className={cn(TABLE_CELL, TABLE_CELL_DENSE, "font-semibold")}>All stages</TableCell>
            <TableCell className={cn(NUM, "font-semibold")}>{formatCount(total)}</TableCell>
            <TableCell className={cn(TABLE_CELL, TABLE_CELL_DENSE)} />
            <TableCell className={cn(TABLE_CELL, TABLE_CELL_DENSE)} />
            <TableCell className={cn(NUM, "font-semibold", past && "text-destructive-ink")}>{formatCount(past)}</TableCell>
            <TableCell className={cn(TABLE_CELL, TABLE_CELL_DENSE, "font-semibold")}>
              {/* An unseen track, so the total's share lines up under the stages' shares. */}
              <span className="flex min-w-0 items-center gap-2">
                <span aria-hidden className="invisible h-2.5 min-w-24 flex-1" />
                <span className="w-12 text-right tabular-nums">{share(past, total)}%</span>
              </span>
            </TableCell>
            <TableCell className={cn(TABLE_CELL, TABLE_CELL_DENSE)} />
          </TableRow>
        </TableBody>
      </Table>
    </section>
  );
}

/* ------------------------------------------------------------ how cases end */

/** A share as a heat step: darker is a bigger share. Written out whole so Tailwind finds each class. */
function heat(share: number): string {
  if (share >= 30) return "bg-chart-1/40";
  if (share >= 20) return "bg-chart-1/25";
  if (share >= 10) return "bg-chart-1/15";
  if (share >= 5) return "bg-chart-1/10";
  return "bg-chart-1/5";
}

/**
 * How cases end (owner, 2026-12-17, board 4 of the canvas's How cases end page): the last 12
 * complete months on the left and each quarter's split on the right, in one panel. It is one
 * table with two column groups rather than two tables side by side, so a quarter cell can
 * never drift off its ending's row and a screen reader hears each one with its row header.
 */
function Endings({ docket }: { docket: CourtDocket }) {
  const e = endings(docket);
  const most = Math.max(1, ...e.lines.filter((l) => l.kind === "item").map((l) => l.cases.length));
  const list = useCaseList<string>();
  const region = "court-endings-cases";
  const open = e.lines.find((l) => l.key === list.open) ?? null;
  /* The first quarter column opens the right-hand group behind a hairline. */
  const split = "border-l border-l-hairline pl-4";

  const quarterCell = (l: (typeof e.lines)[number], q: (typeof e.quarters)[number], i: number, seam: string | false) => {
    const edge = cn(i === 0 && split, seam);
    if (l.kind === "group") {
      return (
        <TableCell key={q.label} className={cn(TABLE_CELL, TABLE_CELL_DENSE, "px-1.5 text-center font-semibold tabular-nums", edge)}>
          {q.groupShares[l.key as EndingGroup]}%
        </TableCell>
      );
    }
    if (l.kind === "item") {
      return (
        <TableCell key={q.label} className={cn(TABLE_CELL, TABLE_CELL_DENSE, "px-1.5", edge)}>
          <span className={cn("block rounded-md px-2 py-1 text-center tabular-nums", heat(q.shares[l.key as EndingKey]))}>
            {q.shares[l.key as EndingKey]}%
          </span>
        </TableCell>
      );
    }
    if (l.kind === "total") {
      return (
        <TableCell key={q.label} className={cn(TABLE_CELL, TABLE_CELL_DENSE, "px-1.5 text-center text-muted-foreground tabular-nums", edge)}>
          {formatCount(q.disposed)}
        </TableCell>
      );
    }
    return <TableCell key={q.label} className={cn(TABLE_CELL, TABLE_CELL_DENSE, "px-1.5", edge)} />;
  };

  return (
    <section aria-labelledby="court-endings" className={PANEL}>
      <div className="flex min-w-0 flex-col gap-1">
        <h3 id="court-endings" className="text-title-s font-semibold">
          How cases end
        </h3>
        <p className={SUB}>
          <span className="font-semibold text-foreground">{formatCount(e.disposed)}</span> disposed in the last 12 complete months
        </p>
      </div>
      <Table className="w-full border-separate border-spacing-0 text-body-compact">
        <caption className="sr-only">How cases ended over the last 12 complete months, and each quarter&rsquo;s share of its disposals</caption>
        <TableHeader>
          <TableRow className={TABLE_HEAD_ROW}>
            <TableHead scope="colgroup" colSpan={4} className="h-auto bg-transparent px-4 pt-0 pb-2 font-normal">
              Last 12 months
            </TableHead>
            <TableHead scope="colgroup" colSpan={e.quarters.length} className={cn("h-auto bg-transparent pt-0 pb-2 font-normal", split)}>
              Each quarter
            </TableHead>
          </TableRow>
          <TableRow className={TABLE_HEAD_ROW}>
            <TableHead className={TABLE_HEAD}>Ended as</TableHead>
            <TableHead className={cn(TABLE_HEAD, "text-right")}>Cases</TableHead>
            <TableHead className={TABLE_HEAD}>Share</TableHead>
            <TableHead className={cn(TABLE_HEAD, "text-right")}>Median days from filing</TableHead>
            {e.quarters.map((q, i) => (
              <TableHead key={q.label} className={cn(TABLE_HEAD, "px-1.5 text-center", i === 0 && split)}>
                {q.label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className={tableBodyClass({ hover: false })}>
          {e.lines.map((l, index) => {
            const strong = l.kind === "group" || l.kind === "total";
            const n = l.cases.length;
            /* A group reads as one block: no rule between Contested and its endings or between
               the endings, only under the group's last ending. Width, not colour, because the
               plate's inert rows repaint the rule's colour under the pointer. */
            const next = e.lines[index + 1];
            const seam = (l.kind === "group" || (l.kind === "item" && next?.kind === "item")) && "border-b-0";
            return (
              <TableRow key={l.key} className={tableRowClass({ hover: false })}>
                <TableCell className={cn(TABLE_CELL, TABLE_CELL_DENSE, strong ? "font-semibold" : "font-normal", l.kind === "item" && "pl-8", seam)}>
                  {l.kind === "aside" ? (
                    <span className="flex flex-col">
                      {l.label}
                      <span className={CAP}>Not a disposal</span>
                    </span>
                  ) : (
                    l.label
                  )}
                </TableCell>
                <TableCell className={cn(TABLE_CELL, TABLE_CELL_DENSE, "text-right tabular-nums", strong && "font-semibold", seam)}>
                  {l.kind === "total" || n === 0 ? (
                    formatCount(n)
                  ) : (
                    <CountButton
                      name={l.label.toLowerCase()}
                      expanded={list.open === l.key}
                      controls={region}
                      onOpen={(from) => list.toggle(l.key, from)}
                      className="justify-end"
                    >
                      {formatCount(n)}
                    </CountButton>
                  )}
                </TableCell>
                <TableCell className={cn(TABLE_CELL, TABLE_CELL_DENSE, strong && "font-semibold", seam)}>
                  <span className="flex items-center gap-3">
                    <span className={cn("w-10 text-right tabular-nums", l.share === null && "text-muted-foreground")}>
                      {l.share === null ? "–" : `${l.share}%`}
                    </span>
                    {l.kind === "item" ? (
                      <span aria-hidden className="block h-2.5 w-28 overflow-hidden rounded-full bg-surface-sunken">
                        <span className="block h-full rounded-full bg-muted-foreground/45" style={{ width: `${(n / most) * 100}%` }} />
                      </span>
                    ) : null}
                  </span>
                </TableCell>
                <TableCell className={cn(TABLE_CELL, TABLE_CELL_DENSE, "text-right tabular-nums", strong && "font-semibold", seam)}>
                  {n ? formatCount(l.medianDays) : "–"}
                </TableCell>
                {e.quarters.map((q, i) => quarterCell(l, q, i, seam))}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <div id={region} className="min-w-0 empty:hidden">
        {open ? (
          <CaseListBox
            key={open.key}
            id={`court-endings-${open.key}`}
            title={`${open.label} · 12 months`}
            summary={`${formatCount(open.cases.length)} ${open.cases.length === 1 ? "case" : "cases"} · longest first`}
            rows={open.cases}
            daysHeader="Days from filing to closing"
            onClose={list.close}
          />
        ) : null}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ judgments */

const NO_TARGET = () => null;

function useJudgmentTarget(court: CourtId): number | null {
  return React.useSyncExternalStore(
    (listener) => subscribeToJudgmentTarget(court, listener),
    () => judgmentTarget(court),
    NO_TARGET,
  );
}

/**
 * The magistrate's judgments (owner, 2026-12-16, board 3 of the judgment card page): this
 * month first, so far against their own target with the pace it is on, and the year beside
 * it. The target is set and changed from the panel's header.
 */
function JudgmentPanel({ docket, court }: { docket: CourtDocket; court: CourtId }) {
  const target = useJudgmentTarget(court);
  const [editing, setEditing] = React.useState(false);
  /* A first target swaps "Set a target" for the pencil, so the dialog's way back is gone: focus goes to the pencil by hand. */
  const change = React.useRef<HTMLButtonElement>(null);
  const { months, usual } = judgmentYear(docket);
  const { now, pace, dayOfMonth, daysInMonth } = judgmentPace(docket);
  const data: CountBar[] = months.map((m) => ({
    /* Two Decembers on one axis: each carries its year, so they are not read as one month. */
    short: m.month % 12 === 11 ? `${monthShortLabel(m.month)} ’${String(Math.floor(m.month / 12)).slice(-2)}` : monthShortLabel(m.month),
    label: `${monthShortLabel(m.month)} ${Math.floor(m.month / 12)}${m.partial ? ", so far" : ""}`,
    value: m.value,
    partial: m.partial,
  }));
  const complete = months.filter((m) => !m.partial);
  const met = target === null ? null : complete.filter((m) => m.value >= target).length;
  const month = new Date(docket.today).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
  /* The bar's scale leaves room past the furthest of the three marks. */
  const scale = Math.max(target ?? 0, pace, now, 1) * 1.2;
  const at = (n: number) => `${Math.min(100, (n / scale) * 100)}%`;

  return (
    <section aria-labelledby="needs-judgments" className={PANEL}>
      {/* Two questions, each under its own heading with its numbers beside it (owner,
          2026-12-16): how this month is going, and how the last 12 months went. The target
          is the panel's one control, in its header; every other number appears once. */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 id="needs-judgments" className="text-title-s font-semibold">
          Judgments
        </h3>
        {target === null ? (
          <p className={cn(SUB, "flex items-center gap-2")}>
            No target set
            <Button type="button" variant="link" aria-haspopup="dialog" onClick={() => setEditing(true)} className="h-auto px-0 text-body-compact">
              Set a target
            </Button>
          </p>
        ) : (
          <p className={cn(SUB, "flex items-center gap-1")}>
            Target <span className="font-semibold text-foreground">{formatCount(target)}</span> a month
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-haspopup="dialog"
              aria-label={`Change the target, ${formatCount(target)} a month`}
              onClick={() => setEditing(true)}
              ref={change}
              className="text-muted-foreground"
            >
              <PencilIcon aria-hidden />
            </Button>
          </p>
        )}
      </div>
      <div className="grid min-w-0 gap-6 xl:grid-cols-[18rem_minmax(0,1fr)] xl:gap-0">
        <section aria-labelledby="judgments-month" className="flex min-w-0 flex-col gap-4 xl:pr-8">
          <div className="flex flex-col gap-0.5">
            <h4 id="judgments-month" className="text-body font-semibold">
              {month} so far
            </h4>
            <p className={CAP}>
              Day {dayOfMonth} of {daysInMonth}
            </p>
          </div>
          <p className="flex items-baseline gap-2">
            <span className="text-display-s font-semibold tabular-nums">{formatCount(now)}</span>
            <span className="text-body text-muted-foreground tabular-nums">{target === null ? "judgments" : `of ${formatCount(target)}`}</span>
          </p>
          {/* So far, then the rest of the way the pace goes (hatched), up to the target's
              mark. A picture of the line under it, so hidden from a screen reader. */}
          <div aria-hidden className="relative h-3 rounded-full bg-track">
            <div className="absolute inset-y-0 left-0 rounded-full bg-chart-1" style={{ width: at(now) }} />
            {pace > now ? (
              <div
                className="absolute inset-y-0 rounded-r-full bg-[repeating-linear-gradient(135deg,var(--color-chart-1)_0_2px,transparent_2px_6px)] opacity-50"
                style={{ left: at(now), width: `calc(${at(pace)} - ${at(now)})` }}
              />
            ) : null}
            {target !== null ? <div className="absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-foreground" style={{ left: at(target) }} /> : null}
          </div>
          <p className={SUB}>
            On pace for <span className="font-semibold text-foreground">{formatCount(pace)}</span> by {daysInMonth} {month.slice(0, 3)}
          </p>
        </section>
        <section aria-labelledby="judgments-year" className="flex min-w-0 flex-col gap-4 xl:border-l xl:border-hairline xl:pl-8">
          <div className="flex flex-col gap-0.5">
            <h4 id="judgments-year" className="text-body font-semibold">
              Last 12 months
            </h4>
            <p className={CAP}>
              {met !== null ? `${formatCount(met)} at target · ` : ""}usual month {formatCount(usual)}
            </p>
          </div>
          <CountBarChart plain title="Judgments each month" unit="judgments" data={data} target={target} targetName="Target" />
        </section>
      </div>
      {editing ? (
        <TargetDialog
          open
          onOpenChange={(next) => {
            setEditing(next);
            if (!next) requestAnimationFrame(() => change.current?.focus());
          }}
          current={target}
          onSave={(value) => setJudgmentTarget(court, value)}
        />
      ) : null}
    </section>
  );
}

/* ------------------------------------------------------------ needs you */

const dayCount = (n: number) => `${formatCount(n)} ${n === 1 ? "day" : "days"}`;

/** The seat's own: the magistrate's judgments first, then their lists. */
function NeedsYou({ docket, court }: { docket: CourtDocket; court: CourtId }) {
  const cards = needsCards(docket);
  const [opening, setOpening] = React.useState<NeedsRow | null>(null);

  return (
    <section aria-labelledby="needs-you" className="flex min-w-0 flex-col gap-4">
      <h2 id="needs-you" className="sr-only">
        Needs you
      </h2>
      {/* The magistrate's own measure leads (owner, 2026-12-16), then their lists. */}
      <JudgmentPanel docket={docket} court={court} />
      {cards.length ? (
        <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((card) => (
            <NeedsCardView key={card.id} card={card} docket={docket} onOpenRow={setOpening} />
          ))}
        </div>
      ) : (
        <NothingWaiting />
      )}

      <NotBuiltDialog
        item={opening?.title ?? null}
        opens={opening?.opens ?? "the case file"}
        open={opening !== null}
        onOpenChange={(next) => (next ? null : setOpening(null))}
      />

    </section>
  );
}

/** The day and month of a hearing, as the card's date block draws them. */
function hearingDay(ms: number): { day: string; month: string; long: string } {
  const d = new Date(ms);
  return {
    day: String(d.getUTCDate()),
    month: d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }),
    long: d.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }),
  };
}

/** The row's second line: its number, then the one fact that list is about. */
function rowMeta(card: NeedsCard, r: NeedsRow, toHearing: number | null): string {
  if (card.id === "ready") return `${r.caseNumber} · ${r.days === 0 ? "reserved today" : `reserved ${dayCount(r.days)} ago`}`;
  if (card.id === "far") return `${r.caseNumber} · ${toHearing === null ? "no date" : toHearing === 0 ? "today" : `in ${dayCount(toHearing)}`}`;
  if (card.id === "chase") return `${r.caseNumber} · ${r.note ?? "Process"}`;
  return `${r.caseNumber}${r.case.stage ? ` · ${stageByKey(r.case.stage).label}` : ""}`;
}

/**
 * One list (board 8, owner 2026-12-16): its name and count, what the days count, the
 * first three cases by next hearing, then the way to all of them on the list's own page.
 * The list's parts are tabs there, not counts here (owner, 2026-12-16).
 */
function NeedsCardView({ card, docket, onOpenRow }: { card: NeedsCard; docket: CourtDocket; onOpenRow: (row: NeedsRow) => void }) {
  const n = card.rows.length;
  const id = `needs-${card.id}`;
  return (
    <section aria-labelledby={id} className={CARD}>
      <div className="flex min-w-0 items-start justify-between gap-2">
        {/* One heading block: the list's name, then what its days count in small print under it. */}
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 id={id} className="text-title-s font-semibold">
            {card.label}
          </h3>
          <p className={CAP}>{card.fact}</p>
        </div>
        <CountTile count={n} />
      </div>
      <ul aria-label={`${card.label}, the first ${card.preview.length} of ${formatCount(n)} by next hearing`} className="flex min-w-0 flex-col border-t border-hairline">
        {card.preview.map((r) => {
          const toHearing = daysToHearing(r, docket);
          const date = r.case.nextHearing === null ? null : hearingDay(r.case.nextHearing);
          const hot = card.id === "chase" && toHearing !== null && toHearing <= HEARING_SOON_DAYS;
          return (
            <li
              key={r.key}
              {...rowActivation(
                /* The fill is drawn under the row, inset from its rules, so the hairlines between rows stay put. */
                "relative isolate flex min-w-0 items-center gap-3 border-b border-hairline py-2.5 last:border-b-0 before:absolute before:inset-x-[-0.5rem] before:inset-y-1 before:-z-10 before:rounded-lg hover:before:bg-surface-sunken",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "flex size-11 shrink-0 flex-col items-center justify-center rounded-lg tabular-nums",
                  hot ? "bg-warning-muted text-warning-muted-foreground" : "bg-surface-sunken text-foreground",
                )}
              >
                <span className="text-body font-semibold leading-none">{date ? date.day : "–"}</span>
                <span className="text-caption font-medium">{date ? date.month : "No date"}</span>
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <button type="button" onClick={() => onOpenRow(r)} {...rowOpener} className={cn(rowOpenerClass, "min-h-0")}>
                  <span className="sr-only">Open </span>
                  {r.title}
                </button>
                <span className={CAP}>
                  {rowMeta(card, r, toHearing)}
                  <span className="sr-only">, next hearing {date ? date.long : "not set"}</span>
                </span>
              </span>
              <span className="shrink-0 text-body-compact font-semibold tabular-nums">
                {card.id === "far" ? `+${dayCount(r.days)}` : dayCount(r.days)}
                <span className="sr-only">, {card.daysLabel.toLowerCase()}</span>
              </span>
            </li>
          );
        })}
      </ul>
      {/* On the right, as the For you cards' "View all"; the arrow lines up with the days above it. */}
      <div className="mt-auto flex justify-end">
        {/* The count is the card's headline, so the link does not say it again; a screen reader still hears whose list it opens. */}
        <Button asChild variant="ghost" className="-mr-3">
          <Link href={card.href}>
            View all
            <span className="sr-only">: {card.label}</span>
            <ArrowRightIcon aria-hidden data-icon="inline-end" />
          </Link>
        </Button>
      </div>
    </section>
  );
}
