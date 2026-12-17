"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowRightIcon, ConstructionIcon, LayoutGridIcon, ListIcon, PencilIcon } from "lucide-react";

import { useCourt } from "@/components/court/court-provider";
import { DashboardDate } from "@/components/employee/dashboard-date";
import { CountBarChart, type CountBar } from "@/components/employee/count-bar-chart";
import { TargetDialog } from "@/components/employee/court-dashboard-for-you";
import { COUNT_LINK } from "@/components/employee/court-dashboard-attention";
import { CourtTrends } from "@/components/employee/court-trends";
import { useCourtDocket } from "@/components/employee/docket-table";
import { CountTile, NothingWaiting } from "@/components/employee/for-you-lists";
import { NotBuiltDialog } from "@/components/employee/not-built-dialog";
import { useCourtRole } from "@/components/employee/use-court-role";
import { TABLE_CELL, TABLE_CELL_DENSE, TABLE_HEAD, TABLE_HEAD_ROW, tableBodyClass, tableRowClass } from "@/components/chrome/table-plate";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CourtId } from "@/lib/court/profiles";
import { courtRoleLabel } from "@/lib/employee/content";
import { COURT_LISTS_VIEW, courtListHref } from "@/lib/employee/court-lists";
import { COURT_LIMITS, DAY_MS, monthShortLabel, type CourtDocket } from "@/lib/employee/court-docket";
import { formatDay } from "@/lib/employee/court-flow";
import { judgmentTarget, setJudgmentTarget, subscribeToJudgmentTarget } from "@/lib/employee/judgment-target";
import {
  benchClerkCards,
  cmoCards,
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
import { registerMonths } from "@/lib/employee/magistrate-view";
import { needsLayout, setNeedsLayout, subscribeToNeedsLayout, type NeedsLayout } from "@/lib/employee/needs-layout";
import { formatCount } from "@/lib/employee/register-rows";
import { REGISTERS_PAGE } from "@/lib/employee/registers";
import { courtSummary, dashboardSeat, judgmentPace } from "@/lib/employee/role-dashboard";
import { rowActivation, rowOpener, rowOpenerClass } from "@/lib/employee/row-activation";
import { cn } from "@/lib/utils";

/**
 * `/employee/dashboard-v5`: the magistrate's dashboard, version 1 (problem statement doc,
 * Version 1 tab, owner 2026-12-16). How the court is doing, read against its own year:
 * Trends (seven measures, owner 2026-12-16), the stages against their limits, and how
 * cases end.
 * Then Needs you: the magistrate's judgments and lists.
 *
 * The scrutiny officer's seat (the CMO / FSO, owner 2026-12-17) opens the same page with
 * its own Needs you: the CMO's lists only, no judgments. The bench clerk's (owner, same day)
 * has the register check, then their lists from note 1.2 §4. The court tab is shared.
 *
 * Numbers carry the story; words are labels and short facts.
 */

/** A top-level block: a lifted card on the canvas. */
const PANEL = "flex min-w-0 flex-col gap-4 rounded-xl border border-hairline bg-card p-4 shadow-raised sm:p-6";
const SUB = "text-body-compact text-muted-foreground tabular-nums";
const CAP = "text-caption text-muted-foreground tabular-nums";

type View = "needs" | "court";

export function MagistrateDashboardScreen() {
  const docket = useCourtDocket();
  const role = useCourtRole();
  const { court } = useCourt();
  const seatName = courtRoleLabel(role, court);
  /* Opens on Needs you (owner, 2026-12-16): the seat's own work changes daily, and the court's
     numbers move over months. The court tab sits in the address (`?view=court`) because its
     counts open pages of their own, and the way back from one, by the trail or the browser,
     lands on the tab it was opened from (owner, 2026-12-17). The rail's Dashboard row carries
     no view, so it still opens on Needs you. */
  const router = useRouter();
  const pathname = usePathname();
  const view: View = useSearchParams().get("view") === COURT_LISTS_VIEW ? "court" : "needs";
  const setView = (next: View) =>
    router.replace(next === "court" ? `${pathname}?view=${COURT_LISTS_VIEW}` : pathname, { scroll: false });
  const seat = dashboardSeat(role);
  const cards = seat === "cmo" ? cmoCards(docket) : seat === "bench-clerk" ? benchClerkCards(docket) : needsCards(docket);
  const waiting = cards.reduce((sum, card) => sum + card.rows.length, 0);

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

      {seat === null ? (
        <section aria-label={`Dashboard, ${seatName}`} className={PANEL}>
          <Empty className="border-0 p-0 py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ConstructionIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle className="text-title-s font-semibold">Not built for this seat</EmptyTitle>
              <EmptyDescription className="text-body text-pretty">
                This version is built for the magistrate, the bench clerk and the scrutiny officer.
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
            {view !== "needs" ? null : (
              <NeedsYou docket={docket} court={court} cards={cards} judgments={seat === "magistrate"} registers={seat === "bench-clerk"} />
            )}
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

/* ------------------------------------------------------------ the court's case lists */

/**
 * A count on the court tab, which opens its cases as a page of their own (owner, 2026-12-17:
 * a side panel first, then the page, so the list has the width of the register tables and the
 * trail leads back). Its accessible name starts with what it shows.
 */
function CountLink({ slug, name, className, children }: { slug: string; name: string; className?: string; children: React.ReactNode }) {
  return (
    <Link href={courtListHref(slug)} className={cn(COUNT_LINK, "inline-flex min-h-10 items-center tabular-nums", className)}>
      {children}
      <span className="sr-only"> {name}, show the cases</span>
    </Link>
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

type AgeKey = "young" | "middle" | "old";

/** Registered pending cases by days since filing, as the court's other dashboard bands them. */
const AGES: { key: AgeKey; name: string }[] = [
  { key: "young", name: "Up to 3 months" },
  { key: "middle", name: "3–6 months" },
  { key: "old", name: "Over 6 months" },
];

/**
 * Each stage against its limit, as a table (owner, 2026-12-17: option 5 of the stages
 * canvas). Numbers first: the cases in the stage, their median days, the limit, how many
 * are past it and what share that is, and the case that has waited longest. Above it, the
 * age of the pending cases at a glance; the table's own column says which stages hold the
 * cases over 6 months (owner, 2026-12-17: board 4 of the Age of pending cases canvas page).
 */
function Stages({ docket }: { docket: CourtDocket }) {
  const rows = stageSpread(docket);
  const total = rows.reduce((sum, r) => sum + r.cases, 0);
  const past = rows.reduce((sum, r) => sum + r.past, 0);
  const share = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);
  const title = "Stages against their limits";
  const NUM = cn(TABLE_CELL, TABLE_CELL_DENSE, "text-right whitespace-nowrap tabular-nums");
  const s = courtSummary(docket);
  const registered = AGES.reduce((sum, a) => sum + s.ages[a.key].length, 0);
  const oldIn = (stage: string) => s.ages.old.filter((a) => a.case.stage === stage);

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
      {/* The glance, then the stage table to drill (owner, 2026-12-17: board 4 of the Time to
          disposal canvas page). The ages count registered cases only, so the line says so: the
          table's total also holds the cases still at registration. */}
      <section aria-labelledby="stages-age" className="flex min-w-0 flex-col gap-2 rounded-lg bg-surface-sunken p-4 sm:px-6">
        {/* What the counts are of sits under the heading, as a panel's subtitle does. */}
        <div className="flex min-w-0 flex-col gap-0.5">
          <h4 id="stages-age" className="text-body-compact font-semibold">
            Age of pending cases
          </h4>
          <p className={CAP}>{formatCount(registered)} registered cases, by days since filing</p>
        </div>
        {/* Three counts laid out as the Time to disposal strip lays out its medians; each opens
            its cases. 6 months is no limit, so nothing here is drawn as a warning. */}
        <dl className="grid min-w-0 gap-4 sm:grid-cols-3 sm:gap-6">
          {AGES.map((a, i) => {
            const count = s.ages[a.key].length;
            return (
              <div key={a.key} className={cn("flex min-w-0 flex-col gap-0.5", i && "sm:border-l sm:border-hairline sm:pl-6")}>
                <dt className="text-body-compact font-medium">{a.name}</dt>
                <dd>
                  <CountLink
                    slug={`age-${a.key}`}
                    name={`pending ${a.name.toLowerCase()}`}
                    /* Headline numbers in ink, as the Time to disposal medians beside them are; the
                       dotted primary underline still says each one opens its cases (owner, 2026-12-17). */
                    className="text-title-l font-semibold text-foreground decoration-primary decoration-dotted decoration-2"
                  >
                    {formatCount(count)}
                  </CountLink>
                </dd>
                <dd className={CAP}>{registered ? Math.round((count / registered) * 100) : 0}% of pending</dd>
              </div>
            );
          })}
        </dl>
      </section>
      <Table className="w-full border-separate border-spacing-0 text-body-compact">
        <caption className="sr-only">{title}</caption>
        <TableHeader>
          <TableRow className={TABLE_HEAD_ROW}>
            <TableHead className={TABLE_HEAD}>Stage</TableHead>
            <TableHead className={cn(TABLE_HEAD, "text-right")}>Cases</TableHead>
            <TableHead className={cn(TABLE_HEAD, "text-right")}>Over 6 months</TableHead>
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
                <TableCell className={NUM}>
                  {/* The ages count registered cases, so a case still at registration has none. */}
                  {r.key === "registration" ? (
                    <span className="text-muted-foreground">–</span>
                  ) : oldIn(r.key).length ? (
                    <CountLink slug={`old-${r.key}`} name={`${r.label.toLowerCase()}, pending over 6 months`} className="justify-end">
                      {formatCount(oldIn(r.key).length)}
                    </CountLink>
                  ) : (
                    <span className="text-muted-foreground">0</span>
                  )}
                </TableCell>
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
            <TableCell className={cn(NUM, "font-semibold")}>{formatCount(s.ages.old.length)}</TableCell>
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
  const s = courtSummary(docket);
  const most = Math.max(1, ...e.lines.filter((l) => l.kind === "item").map((l) => l.cases.length));
  const medians = [
    { name: "All disposed", days: s.medianDays.all, cases: s.year.disposed },
    { name: "Contested", days: s.medianDays.contested, cases: s.year.contested },
    { name: "Uncontested", days: s.medianDays.uncontested, cases: s.year.uncontested },
  ];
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
        <p className={SUB}>Last 12 complete months</p>
      </div>
      {/* The glance first, the table under it to drill (owner, 2026-12-17: board 3 of the Time
          to disposal canvas page; the age of pending cases moved to Stages with board 4, as it
          counts open cases and this panel counts ended ones). The disposed count lives in the
          strip, so the subtitle does not say it again. */}
      <section aria-labelledby="endings-time" className="flex min-w-0 flex-col gap-2 rounded-lg bg-surface-sunken p-4 sm:px-6">
        <h4 id="endings-time" className="text-body-compact font-semibold">
          Time to disposal
        </h4>
        <dl className="grid min-w-0 gap-4 sm:grid-cols-3 sm:gap-6">
          {medians.map((m, i) => (
            <div key={m.name} className={cn("flex min-w-0 flex-col gap-0.5", i && "sm:border-l sm:border-hairline sm:pl-6")}>
              <dt className="text-body-compact font-medium">{m.name}</dt>
              <dd className="flex items-baseline gap-1.5">
                <span className="text-title-l font-semibold tabular-nums">{formatCount(m.days)}</span>
                <span className="text-body-compact text-muted-foreground">days</span>
              </dd>
              <dd className={CAP}>median · {formatCount(m.cases)} cases</dd>
            </div>
          ))}
        </dl>
      </section>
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
                    <CountLink slug={`ended-${l.key}`} name={l.label.toLowerCase()} className="justify-end">
                      {formatCount(n)}
                    </CountLink>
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

const CARDS_ON_SERVER = (): NeedsLayout => "cards";

/**
 * The seat's own: the magistrate's judgments first, then their lists; the CMO's lists alone
 * on theirs; the bench clerk's register check, then their lists.
 */
function NeedsYou({
  docket,
  court,
  cards,
  judgments,
  registers,
}: {
  docket: CourtDocket;
  court: CourtId;
  cards: NeedsCard[];
  judgments: boolean;
  registers: boolean;
}) {
  const [opening, setOpening] = React.useState<NeedsRow | null>(null);
  const waiting = cards.reduce((sum, card) => sum + card.rows.length, 0);
  const layout = React.useSyncExternalStore(subscribeToNeedsLayout, needsLayout, CARDS_ON_SERVER);

  return (
    <section aria-labelledby="needs-you" className="flex min-w-0 flex-col gap-4">
      <h2 id="needs-you" className="sr-only">
        Needs you
      </h2>
      {/* The magistrate's own measure leads (owner, 2026-12-16), then their lists; the bench
          clerk's register check leads theirs the same way (owner, 2026-12-17). */}
      {judgments ? <JudgmentPanel docket={docket} court={court} /> : null}
      {registers ? <RegisterCheck docket={docket} /> : null}
      {cards.length ? (
        /* One panel holding the seat's lists, as cards or as a list, the reader's choice
           (owner, 2026-12-17). Cards sit side by side by the panel's own width: three across
           on a desktop, two, then one on a phone; the list stacks them full width. */
        <section aria-labelledby="needs-lists" className={cn(PANEL, "@container")}>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <h3 id="needs-lists" className="text-title-s font-semibold">
                Needs you
              </h3>
              <p className={SUB}>
                {formatCount(waiting)} {waiting === 1 ? "case" : "cases"}
              </p>
            </div>
            <SegmentedControl
              size="compact"
              type="single"
              value={layout}
              onValueChange={(value) => value && setNeedsLayout(value as NeedsLayout)}
              aria-label="Show the lists as"
              className="shrink-0"
            >
              <SegmentedControlItem value="cards">
                <span className="flex items-center gap-1.5">
                  <LayoutGridIcon aria-hidden className="size-4" />
                  Cards
                </span>
              </SegmentedControlItem>
              <SegmentedControlItem value="list">
                <span className="flex items-center gap-1.5">
                  <ListIcon aria-hidden className="size-4" />
                  List
                </span>
              </SegmentedControlItem>
            </SegmentedControl>
          </div>
          <div
            className={cn(
              "min-w-0 gap-4",
              layout === "cards" ? "grid grid-cols-1 items-stretch @xl:grid-cols-2 @5xl:grid-cols-3" : "flex flex-col",
            )}
          >
            {cards.map((card) => (
              <NeedsGroup key={card.id} card={card} docket={docket} layout={layout} onOpenRow={setOpening} />
            ))}
          </div>
        </section>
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

/** The lists whose rows are process to chase: their hearing date warns when it is close. */
const CHASED = new Set<NeedsCard["id"]>(["hearingSoon", "unpaid", "undelivered", "summons", "coverNotSubmitted", "coverNotBack"]);

/** "25 Nov": a day on a row's second line. */
function shortDay(ms: number): string {
  const { day, month } = hearingDay(ms);
  return `${day} ${month}`;
}

/**
 * The one fact a row gives after its case number (rows option A, owner 2026-12-17): what the
 * list is about for this case. The stage is left out; the list's header already says what
 * its days count.
 */
function rowFact(card: NeedsCard, r: NeedsRow, toHearing: number | null, today: number): string | undefined {
  /* The days count back from today to the day it was reserved, paid, sent or last heard. */
  const back = shortDay(today - r.days * DAY_MS);
  switch (card.id) {
    case "ready":
      return `reserved ${back}`;
    case "far":
      return toHearing === null ? "no date" : toHearing === 0 ? "today" : `in ${dayCount(toHearing)}`;
    case "unpaid":
    case "undelivered":
    case "coverNotBack":
    case "hearingSoon":
      return r.note ?? "Process";
    case "coverNotSubmitted":
      return `${r.note ?? "Process"}, paid ${back}`;
    case "silent":
      return `last activity ${back}`;
    case "summons":
      return `sent ${back}`;
    case "undated":
      return `last heard ${back}`;
    case "overdue":
      /* The limit alone (owner, 2026-12-17): each stage has its own, so it tells the stage, and
         the list's page carries the stage column and a tab for each. */
      return r.case.stage ? `limit ${dayCount(COURT_LIMITS.stages[r.case.stage])}` : undefined;
  }
}

/**
 * One list inside the Needs you panel, in the reader's layout (owner, 2026-12-17). As a
 * card: the list's name with what its days count under it and its count in a tile, as the
 * v5 cards drew them, then its first cases, then "View all". As a list row: a header bar
 * with the name and count (option 2 of the Needs you canvas page), the cases, then a row to
 * the rest. Rows have Today's hearings' shape either way (a date square, the case name,
 * what it is up for and its number) and open the case themselves, with no separate button.
 */
function NeedsGroup({
  card,
  docket,
  layout,
  onOpenRow,
}: {
  card: NeedsCard;
  docket: CourtDocket;
  layout: NeedsLayout;
  onOpenRow: (row: NeedsRow) => void;
}) {
  const n = card.rows.length;
  const id = `needs-${card.id}`;
  const more = n - card.preview.length;
  const cards = layout === "cards";
  return (
    <section
      aria-labelledby={id}
      className={
        cards
          ? "flex min-w-0 flex-col gap-3 rounded-xl border border-hairline bg-card p-4 sm:p-6"
          : "flex min-w-0 flex-col overflow-hidden rounded-lg border border-hairline"
      }
    >
      {cards ? (
        <div className="flex min-w-0 items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-0.5">
            {/* A step under the panel's own "Needs you", as the For you cards title theirs
                (owner, 2026-12-17: the title size read too big inside the panel). */}
            <h4 id={id} className="text-body font-semibold">
              {card.label}
            </h4>
            <p className={CAP}>{card.fact}</p>
          </div>
          <CountTile count={n} />
        </div>
      ) : (
        <div className="flex min-h-11 min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-hairline bg-surface-sunken px-4 py-2">
          <h4 id={id} className="text-body-compact font-semibold">
            {card.label}
            <span className="ml-2 font-normal text-muted-foreground tabular-nums">
              {formatCount(n)}
              <span className="sr-only"> {n === 1 ? "case" : "cases"}</span>
            </span>
          </h4>
          <p className={CAP}>{card.fact}</p>
        </div>
      )}
      {/* An empty list never reaches here: it is left out until its first case. */}
      <ul
        aria-label={`${card.label}, the first ${card.preview.length} of ${formatCount(n)} ${card.id === "undated" ? "waiting longest" : "by next hearing"}`}
        className={cn("flex min-w-0 flex-col", cards && "border-t border-hairline")}
      >
        {card.preview.map((r) => {
          const toHearing = daysToHearing(r, docket);
          const date = r.case.nextHearing === null ? null : hearingDay(r.case.nextHearing);
          /* Process with a hearing this close can still be saved by chasing it now. */
          const hot = CHASED.has(card.id) && toHearing !== null && toHearing <= HEARING_SOON_DAYS;
          /* A judgment reserved longer than the judgement stage allows. */
          const late = card.id === "ready" && r.days > COURT_LIMITS.stages.judgement;
          /* One fact after the number, in both layouts (owner, 2026-12-17, rows option A). */
          const fact = rowFact(card, r, toHearing, docket.today);
          /* In a card the rows run edge to edge of its padding, and the hover fill is drawn
             under the row, inset from its rules, so the hairlines between rows stay put. */
          const rowClass = cards
            ? "relative isolate flex min-w-0 items-start gap-3 border-b border-hairline py-3 last:border-b-0"
            : "flex min-w-0 items-start gap-3 border-b border-hairline px-4 py-3 last:border-b-0";
          const hover = cards
            ? "before:absolute before:inset-x-[-0.5rem] before:inset-y-1 before:-z-10 before:rounded-lg hover:before:bg-surface-sunken"
            : "hover:bg-accent";
          return (
            <li key={r.key} {...(card.inert ? { className: rowClass } : rowActivation(cn(rowClass, hover)))}>
              {/* A list of cases with no date has no date to show: the square would say "No date" on every row. */}
              {card.id === "undated" ? null : (
                <span
                  aria-hidden
                  className={cn(
                    "flex size-11 shrink-0 flex-col items-center justify-center rounded-lg tabular-nums",
                    hot ? "bg-warning-muted text-warning-muted-foreground" : "bg-surface-sunken text-foreground",
                  )}
                >
                  <span className={cn("text-caption", hot ? "" : "text-muted-foreground")}>{date ? date.month : "No date"}</span>
                  <span className="text-body font-semibold leading-none">{date ? date.day : "–"}</span>
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  {card.inert ? (
                    <span className="text-body-compact font-semibold text-foreground">{r.title}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenRow(r)}
                      {...rowOpener}
                      className={cn(rowOpenerClass, "min-h-0 w-auto text-body-compact font-semibold")}
                    >
                      <span className="sr-only">Open </span>
                      {r.title}
                    </button>
                  )}
                </span>
                <span className={CAP}>
                  <span className="font-mono">{r.caseNumber}</span>
                  {fact ? ` · ${fact}` : ""}
                  {card.id === "undated" ? null : <span className="sr-only">, next hearing {date ? date.long : "not set"}</span>}
                </span>
              </span>
              {/* A late judgment's figure turns amber and says why under it: a badge beside the
                  name wrapped under it in a card. */}
              <span className={cn("flex shrink-0 flex-col items-end text-body-compact font-semibold tabular-nums", late && "text-warning-ink")}>
                <span>
                  {card.id === "far" ? `+${dayCount(r.days)}` : card.id === "hearingSoon" && r.days === 0 ? "Today" : dayCount(r.days)}
                  <span className="sr-only">, {card.daysLabel.toLowerCase()}</span>
                </span>
                {late ? <span className="text-caption font-normal">over limit</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
      {more <= 0 ? null : cards && card.href ? (
        /* At the card's foot, so cards in a row line up; the count is the card's headline,
           so the link does not say it again. A screen reader still hears whose list it opens. */
        <div className="mt-auto flex justify-end">
          <Button asChild variant="ghost" className="-mr-3">
            <Link href={card.href}>
              View all
              <span className="sr-only">: {card.label}, {formatCount(n)} {n === 1 ? "case" : "cases"}</span>
              <ArrowRightIcon aria-hidden data-icon="inline-end" />
            </Link>
          </Button>
        </div>
      ) : card.href ? (
        <Link
          href={card.href}
          className="mt-auto flex min-h-11 items-center justify-between gap-4 border-t border-hairline px-4 text-body-compact text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-focus-ring focus-visible:ring-inset"
        >
          <span className="tabular-nums">
            {formatCount(more)} more
            <span className="sr-only">: {card.label}, all {formatCount(n)} on the list&rsquo;s page</span>
          </span>
          <ArrowRightIcon aria-hidden className="size-4 shrink-0" />
        </Link>
      ) : (
        /* A list with no page of its own yet still says how many are left; it opens nothing. */
        <p className={cn("mt-auto flex min-h-11 items-center text-body-compact text-muted-foreground tabular-nums", !cards && "border-t border-hairline px-4")}>
          {formatCount(more)} more
        </p>
      )}
    </section>
  );
}

/* ------------------------------------------------------- register check */

/** "December 2026", from a month key (year × 12 + month). */
const monthLongLabel = (key: number) =>
  new Date(Date.UTC(Math.floor(key / 12), key % 12, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

const REGISTER_COLUMNS: { name: string; value: (m: ReturnType<typeof registerMonths>[number]) => number }[] = [
  { name: "Judgments", value: (m) => m.judgments },
  { name: "ST disposed", value: (m) => m.stDisposed },
  { name: "CMP disposed", value: (m) => m.cmpDisposed },
  { name: "To LPR", value: (m) => m.toLongPending },
  { name: "ST pending", value: (m) => m.stPending },
  { name: "CMP pending", value: (m) => m.cmpPending },
  { name: "LPR", value: (m) => m.longPending },
];

/**
 * The bench clerk's register check (note 1.2 §4 A, owner 2026-12-17): this month so far and
 * the two before it, the counts staff tick against the physical registers. A mismatch is a
 * data-entry gap; DRISTI cannot see the paper side, so the check is the clerk's.
 */
function RegisterCheck({ docket }: { docket: CourtDocket }) {
  const months = registerMonths(docket, 2);
  return (
    <section aria-labelledby="register-check" className={PANEL}>
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 id="register-check" className="text-title-s font-semibold">
            Register check
          </h3>
          <p className={SUB}>Counts to tick against the paper registers</p>
        </div>
        {/* Pulled out by its own padding on both sides: its label lines up with the heading
            when it wraps under it on a phone, and with the panel's edge beside it. */}
        <Button asChild variant="ghost" className="-mr-3 -ml-4">
          <Link href={REGISTERS_PAGE.href}>
            Open registers
            <ArrowRightIcon aria-hidden data-icon="inline-end" />
          </Link>
        </Button>
      </div>
      <div className="min-w-0 overflow-x-auto">
        <Table className="w-full border-separate border-spacing-0 text-body-compact tabular-nums">
          <caption className="sr-only">Register check, by month</caption>
          <TableHeader>
            <TableRow className={TABLE_HEAD_ROW}>
              <TableHead className={cn(TABLE_HEAD, "whitespace-nowrap")}>Month</TableHead>
              {REGISTER_COLUMNS.map((c) => (
                <TableHead key={c.name} className={cn(TABLE_HEAD, "text-right whitespace-nowrap")}>
                  {c.name}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody className={tableBodyClass({ hover: false })}>
            {months.map((m) => (
              <TableRow key={m.month} className={tableRowClass({ hover: false })}>
                <TableCell className={cn(TABLE_CELL, TABLE_CELL_DENSE, "font-medium whitespace-nowrap")}>
                  {monthLongLabel(m.month)}
                  {m.partial ? <span className="font-normal text-muted-foreground"> · so far</span> : null}
                </TableCell>
                {REGISTER_COLUMNS.map((c) => (
                  <TableCell key={c.name} className={cn(TABLE_CELL, TABLE_CELL_DENSE, "text-right")}>
                    {formatCount(c.value(m))}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
