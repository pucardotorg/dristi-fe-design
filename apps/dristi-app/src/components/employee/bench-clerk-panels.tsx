"use client";

import { TABLE_CELL, TABLE_CELL_DENSE, TABLE_HEAD, TABLE_HEAD_ROW, tableBodyClass, tableRowClass } from "@/components/chrome/table-plate";
import { PANEL_CLASS } from "@/components/filing/form-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CourtDocket } from "@/lib/employee/court-docket";
import { GAP_BANDS, gapSpread, type GapSpreadRow } from "@/lib/employee/magistrate-dashboard";
import { formatCount } from "@/lib/employee/register-rows";
import { processTimes } from "@/lib/employee/role-dashboard";
import { cn } from "@/lib/utils";

/**
 * The bench clerk's two Read panels (note 1.2 §4 B and D; owner, 2026-12-17, from the
 * board-vs-built canvas page): how far apart hearings are set, stage by stage, and how long
 * process takes to be paid for and delivered. They sit under the seat's lists and the
 * register check, side by side (owner, 2026-12-17, board 1 of the lower-panels canvas page):
 * the lists change daily, these over months. To fit half a page, each table's count sits
 * under its row's name instead of in a column of its own.
 */

const PANEL = cn("flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 sm:p-6", PANEL_CLASS);
const SUB = "text-body-compact text-muted-foreground tabular-nums";
const NUM = cn(TABLE_CELL, TABLE_CELL_DENSE, "text-right whitespace-nowrap tabular-nums");

/** "25 d" on screen, "25 days" to a screen reader; one decimal where the value has one. */
function Days({ n, decimals = 0 }: { n: number; decimals?: number }) {
  const shown = decimals ? n.toFixed(decimals) : formatCount(n);
  return (
    <>
      {shown}
      <span aria-hidden> d</span>
      <span className="sr-only"> {n === 1 ? "day" : "days"}</span>
    </>
  );
}

/** A row's name with its count under it, in place of a count column. */
function Named({ name, count, strong = false }: { name: string; count: string; strong?: boolean }) {
  return (
    <span className="flex flex-col">
      <span className={strong ? "font-semibold" : "font-medium"}>{name}</span>
      <span className="text-caption text-muted-foreground tabular-nums">{count}</span>
    </span>
  );
}

/** "Up to 7 d" in the header, "Up to 7 days" to a screen reader. */
function BandLabel({ band }: { band: (typeof GAP_BANDS)[number] }) {
  const shown = { week: "Up to 7", fortnight: "8–14", month: "15–30", longer: "Over 30" }[band.key];
  return (
    <>
      {shown}
      <span aria-hidden> d</span>
      <span className="sr-only"> days</span>
    </>
  );
}

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

/**
 * Time between hearings (§4 B): "aggregate, and by stage (frequency distribution)… look at
 * the long tail of the distribution, not just the average". Each stage's gaps as shares of
 * four bands, the median beside them; the last band is the long tail. No bar: the owner found
 * it added nothing to the number (2026-12-17).
 */
export function HearingGapsPanel({ docket }: { docket: CourtDocket }) {
  const rows = gapSpread(docket);
  const stages = rows.filter((r) => r.key !== "all");
  const all = rows.find((r) => r.key === "all")!;

  const line = (r: GapSpreadRow, total: boolean) => {
    const strong = total && "font-semibold";
    return (
      <TableRow key={r.key} className={tableRowClass({ hover: false })}>
        <TableCell className={cn(TABLE_CELL, TABLE_CELL_DENSE, "whitespace-nowrap")}>
          <Named name={r.label} strong={total} count={`${formatCount(r.gaps)} ${r.gaps === 1 ? "gap" : "gaps"}`} />
        </TableCell>
        <TableCell className={cn(NUM, strong)}>{r.median === null ? <span className="text-muted-foreground">–</span> : <Days n={r.median} />}</TableCell>
        {GAP_BANDS.map((b) => (
          <TableCell key={b.key} className={cn(NUM, strong)}>
            {r.gaps ? `${pct(r.bands[b.key], r.gaps)}%` : <span className="text-muted-foreground">–</span>}
          </TableCell>
        ))}
      </TableRow>
    );
  };

  return (
    <section aria-labelledby="hearing-gaps" className={PANEL}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <h3 id="hearing-gaps" className="text-title-s font-semibold">
          Time between hearings
        </h3>
        <p className={SUB}>{formatCount(all.gaps)} gaps between two hearings, every one on record</p>
      </div>
      <Table className="w-full border-separate border-spacing-0 text-body-compact">
        <caption className="sr-only">Time between hearings, by stage: share of gaps in each band</caption>
        <TableHeader>
          <TableRow className={TABLE_HEAD_ROW}>
            <td colSpan={2} className="p-0" />
            <TableHead scope="colgroup" colSpan={GAP_BANDS.length} className="h-auto bg-transparent px-4 pt-0 pb-2 font-normal">
              Share of gaps
            </TableHead>
          </TableRow>
          <TableRow className={TABLE_HEAD_ROW}>
            <TableHead className={TABLE_HEAD}>Stage</TableHead>
            <TableHead className={cn(TABLE_HEAD, "text-right")}>Median</TableHead>
            {GAP_BANDS.map((b) => (
              <TableHead key={b.key} className={cn(TABLE_HEAD, "text-right whitespace-nowrap")}>
                <BandLabel band={b} />
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className={tableBodyClass({ hover: false })}>
          {stages.map((r) => line(r, false))}
          {line(all, true)}
        </TableBody>
      </Table>
    </section>
  );
}

/**
 * Time to pay and deliver (§4 D): "average time for payment and delivery: notice, summons,
 * warrant", to compare the types and target the slowest. Payment counts from issue, and
 * delivery from payment, over the process that reached each step.
 */
export function ProcessTimesPanel({ docket }: { docket: CourtDocket }) {
  const rows = processTimes(docket);

  return (
    <section aria-labelledby="process-times" className={PANEL}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <h3 id="process-times" className="text-title-s font-semibold">
          Time to pay and deliver
        </h3>
        <p className={SUB}>Average days from issue to payment, then payment to delivery</p>
      </div>
      <Table className="w-full border-separate border-spacing-0 text-body-compact">
        <caption className="sr-only">Time to pay and deliver, by process</caption>
        <TableHeader>
          <TableRow className={TABLE_HEAD_ROW}>
            <TableHead className={TABLE_HEAD}>Process</TableHead>
            <TableHead className={cn(TABLE_HEAD, "text-right whitespace-nowrap")}>
              To pay<span className="sr-only">, days from issue</span>
            </TableHead>
            <TableHead className={cn(TABLE_HEAD, "text-right whitespace-nowrap")}>
              To deliver<span className="sr-only">, days from payment</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className={tableBodyClass({ hover: false })}>
          {rows.map((r) => (
            <TableRow key={r.type} className={tableRowClass({ hover: false })}>
              <TableCell className={cn(TABLE_CELL, TABLE_CELL_DENSE, "whitespace-nowrap")}>
                <Named name={r.type} count={`${formatCount(r.issued)} issued`} />
              </TableCell>
              <TableCell className={NUM}>{r.issued ? <Days n={r.toPayment} decimals={1} /> : <span className="text-muted-foreground">–</span>}</TableCell>
              <TableCell className={NUM}>{r.issued ? <Days n={r.toDelivery} decimals={1} /> : <span className="text-muted-foreground">–</span>}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
