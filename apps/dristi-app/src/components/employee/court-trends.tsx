"use client";

import * as React from "react";
import { CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceDot, XAxis, YAxis } from "recharts";

import { DashboardDatePicker } from "@/components/employee/dashboard-date-picker";
import { PANEL_CLASS } from "@/components/filing/form-card";
import { Badge } from "@/components/ui/badge";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import type { CourtDocket } from "@/lib/employee/court-docket";
import { trendMonths, trendOpening, trendPresets, type Period } from "@/lib/employee/court-flow";
import { courtTrends, type CourtTrend, type TrendMonth } from "@/lib/employee/court-trends";
import { VERDICT_LABEL, type YearBand } from "@/lib/employee/magistrate-dashboard";
import type { HealthId } from "@/lib/employee/role-dashboard";
import { formatCount } from "@/lib/employee/register-rows";
import { cn } from "@/lib/utils";

/**
 * Trends on the magistrate's dashboard (Trends canvas, option B, owner 2026-12-16): the old
 * Trends panel with its clutter taken out. A rail of seven measures, each with its latest
 * reading and verdict on two lines, about as tall as the chart (owner found the rail with a
 * small line per measure overwhelming, 2026-12-16); the picked measure opens beside it with
 * its chart and a key.
 * The date picker picks the months, the last 12 by default (owner asked for it back).
 *
 * Cut from the old panel: the summary sentence, the four fact cards, the help line and the
 * comparison with last month. The verdict and the usual range are the year band the overview
 * cards used (owner, 2026-12-16); the cards were then folded in here, the same day, and the
 * chart shades that range. Axes start at 0. Part of a month is dashed and not judged.
 */

/** A top-level block on the magistrate's dashboard, as its sibling panels draw theirs. */
const PANEL = cn("flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 sm:p-6", PANEL_CLASS);
const SUB = "text-body-compact text-muted-foreground tabular-nums";

/** The cards' verdict colours: good or bad news for the court, or neither. */
const TONE: Record<YearBand["tone"], { badge: "success" | "destructive" | "secondary"; ink: string }> = {
  good: { badge: "success", ink: "text-success-ink" },
  bad: { badge: "destructive", ink: "text-destructive-ink" },
  none: { badge: "secondary", ink: "text-muted-foreground" },
};

/** How each reading on the line is made, after the latest reading. */
const SPAN: Partial<Record<HealthId, string>> = {
  pending: "counted at each month end",
  old: "filed over 6 months ago, counted at each month end",
  onProcess: "process issued and not yet delivered, counted at each month end",
  disposalRate: "closed for every 100 filed, each month",
  timeToDisposal: "from filing, for cases disposed each month",
  hearingGap: "from one hearing to the next, each month",
  judgments: "convictions and acquittals, each month",
};

function amount(t: CourtTrend, v: number): string {
  const n = Math.abs(v) < 20 && !Number.isInteger(v) ? v.toFixed(1) : formatCount(Math.round(v));
  return t.unit === "%" ? `${n}%` : t.unit === "days" ? `${n} days` : n;
}

/** The reading a measure shows at rest: its latest judged month, or a lone part-month. */
const shown = (t: CourtTrend): TrendMonth => t.months[t.latest] ?? t.months[t.months.length - 1];

const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthLong = (key: number) => `${MONTHS_LONG[key % 12]} ${Math.floor(key / 12)}`;

export function CourtTrends({ docket }: { docket: CourtDocket }) {
  const opening = trendOpening(docket);
  /* `null` until the reader picks, so the default follows the court's today. */
  const [picked, setPicked] = React.useState<Period | null>(null);
  const period = picked ?? opening;
  const trends = courtTrends(docket, period);
  const [selected, setSelected] = React.useState<HealthId>(trends[0].id);
  const trend = trends.find((t) => t.id === selected) ?? trends[0];
  const tabs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const monthSpan = (p: Period) => {
    const r = trendMonths(p);
    return r.from === r.to ? `charts show ${monthLong(r.from)}` : `charts show ${monthLong(r.from)} to ${monthLong(r.to)}`;
  };

  const move = (to: number) => {
    const i = (to + trends.length) % trends.length;
    setSelected(trends[i].id);
    tabs.current[i]?.focus();
  };

  return (
    <section aria-labelledby="court-trends" className={PANEL}>
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-6 gap-y-3">
        {/* No subtitle: the picker beside the title already names the range (owner review of the
            headings, 2026-12-17). */}
        <h3 id="court-trends" className="min-w-0 flex-1 basis-60 text-title-s font-semibold">
          Trends
        </h3>
        <DashboardDatePicker
          docket={docket}
          value={period}
          defaultValue={opening}
          defaultLabel="Last 12 months"
          presets={trendPresets(docket)}
          idPrefix="court-trend-picker"
          dayNote="charts show that month, up to that day"
          rangeNote={monthSpan}
          onChange={(next) => setPicked(next.from === opening.from && next.to === opening.to ? null : next)}
        />
      </div>

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-6">
        <div
          role="tablist"
          aria-label="Measures"
          aria-orientation="vertical"
          className="flex min-w-0 snap-x snap-mandatory overflow-x-auto rounded-lg border border-hairline bg-surface-sunken lg:snap-none lg:flex-col lg:overflow-hidden"
        >
          {trends.map((t, i) => {
            const on = t.id === trend.id;
            const at = shown(t);
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                id={`court-trend-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls="court-trend-panel"
                tabIndex={on ? 0 : -1}
                onClick={() => setSelected(t.id)}
                onKeyDown={(event) => {
                  const step: Record<string, number> = {
                    ArrowDown: i + 1,
                    ArrowRight: i + 1,
                    ArrowUp: i - 1,
                    ArrowLeft: i - 1,
                    Home: 0,
                    End: trends.length - 1,
                  };
                  if (event.key in step) {
                    event.preventDefault();
                    move(step[event.key]);
                  }
                }}
                className={cn(
                  "relative grid min-w-52 shrink-0 snap-start cursor-pointer max-lg:w-72 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-hairline px-4 py-2.5 text-left outline-none transition-colors not-last:border-b focus-visible:ring-3 focus-visible:ring-focus-ring focus-visible:ring-inset motion-reduce:transition-none max-lg:not-last:border-r max-lg:not-last:border-b-0",
                  /* On a phone each measure is a fixed width short of the rail's, so a long label
                     wraps, the next measure peeks in, and a picked one snaps into view whole. */
                  /* The picked measure is lifted out of the well onto the card's white, with a
                     teal bar on its leading edge (under it on a phone, where the rail runs across). */
                  "before:absolute before:bg-primary before:opacity-0 lg:before:inset-y-0 lg:before:left-0 lg:before:w-1 max-lg:before:inset-x-0 max-lg:before:bottom-0 max-lg:before:h-1",
                  on ? "bg-card shadow-raised before:opacity-100" : "hover:bg-accent",
                )}
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className={cn("text-body-compact", on ? "font-semibold text-foreground" : "text-muted-foreground")}>
                    {t.label}
                  </span>
                  <span className={cn("text-caption", t.band ? TONE[t.band.tone].ink : "text-muted-foreground")}>
                    {t.band ? VERDICT_LABEL[t.band.verdict] : "Too few months to judge"}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-0.5">
                  <span className="text-title-s font-semibold whitespace-nowrap tabular-nums">
                    {t.unit === "days" ? formatCount(at.value) : amount(t, at.value)}
                    {t.unit === "days" ? <span className="text-body-compact font-normal text-muted-foreground"> days</span> : null}
                  </span>
                  {/* Pending split by register under its count (note 1.2 §1a, owner 2026-12-17),
                      read on the same day as the count, so the two always add up. */}
                  {t.id === "pending" && at.parts ? (
                    <span className="text-caption whitespace-nowrap text-muted-foreground tabular-nums">{at.parts}</span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
        <TrendDetail key={trend.id} trend={trend} />
      </div>
    </section>
  );
}

/** Round steps from 0 that take in every value. */
function ticksFromZero(max: number): number[] {
  const rough = (max || 1) / 4;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= rough) ?? 10 * mag;
  const top = Math.ceil((max * 1.05) / step) * step;
  const out: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) out.push(Number(v.toFixed(6)));
  return out;
}

type Row = { name: string; month: TrendMonth; value: number; solid: number | null; tail: number | null };

function TrendDetail({ trend }: { trend: CourtTrend }) {
  const at = shown(trend);
  const end = trend.months[trend.months.length - 1];
  const partial = end.partial;
  const { band } = trend;
  const tone = band ? TONE[band.tone] : null;
  const usual = band ? `${amount(trend, band.low).replace(/( days|%)$/, "")}–${amount(trend, band.high)}` : null;
  const rows: Row[] = trend.months.map((m, i) => ({
    name: m.label,
    month: m,
    value: m.value,
    solid: i <= trend.latest ? m.value : null,
    tail: partial && i >= trend.latest ? m.value : null,
  }));
  const ticks = ticksFromZero(Math.max(...trend.months.map((m) => m.value), band?.high ?? 0));
  const best = trend.best === null ? null : trend.months[trend.best];
  const worst = trend.worst === null ? null : trend.months[trend.worst];
  const config = { value: { label: trend.label, color: "var(--color-chart-1)" } } satisfies ChartConfig;
  const tick = (v: number) => (trend.unit === "%" ? `${v}%` : formatCount(v));

  return (
    <div id="court-trend-panel" role="tabpanel" aria-labelledby={`court-trend-tab-${trend.id}`} className="flex min-w-0 flex-col gap-4">
      {/* Two lines (owner review of the headings, 2026-12-17): the measure with its verdict
          beside it, then the latest reading and how a reading is made. The rail already shows
          the number large; the usual range is the first fact under the chart. */}
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h4 className="text-body font-semibold">{trend.label}</h4>
          {band && tone ? <Badge variant={tone.badge}>{VERDICT_LABEL[band.verdict]}</Badge> : null}
        </div>
        <p className={SUB}>
          <span className="font-semibold text-foreground">{amount(trend, at.value)}</span>{" "}
          {at.today ? "today" : `in ${at.full}`}
          {at.partial ? ", so far" : ""}
          {SPAN[trend.id] ? ` · ${SPAN[trend.id]}` : ""}
        </p>
      </div>

      <figure className="flex min-w-0 flex-col gap-2">
        <ChartContainer config={config} className="aspect-auto h-60 w-full">
          <ComposedChart
            accessibilityLayer
            data={rows}
            margin={{ top: 12, right: 12, left: 0, bottom: 0 }}
            title={`${trend.label} by month`}
          >
            <CartesianGrid vertical={false} />
            <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} minTickGap={8} />
            <YAxis
              width={48}
              tickLine={false}
              axisLine={false}
              ticks={ticks}
              domain={[0, ticks[ticks.length - 1]]}
              tickFormatter={tick}
            />
            {/* The year's usual range, shaded. */}
            {band ? <ReferenceArea y1={band.low} y2={band.high} fill="var(--color-info-muted)" fillOpacity={1} stroke="none" /> : null}
            <Line
              dataKey="solid"
              type="linear"
              stroke="var(--color-value)"
              strokeWidth={2.25}
              dot={rows.length === 1 ? { r: 4, fill: "var(--color-value)" } : false}
              activeDot={{ r: 5, fill: "var(--color-value)", stroke: "var(--color-card)", strokeWidth: 2 }}
              isAnimationActive={false}
            />
            {partial ? (
              <Line
                dataKey="tail"
                type="linear"
                stroke="var(--color-value)"
                strokeWidth={2.25}
                strokeDasharray="4 4"
                dot={rows.length === 1 ? { r: 4, fill: "var(--color-card)", stroke: "var(--color-value)" } : false}
                activeDot={{ r: 5, fill: "var(--color-value)", stroke: "var(--color-card)", strokeWidth: 2 }}
                isAnimationActive={false}
              />
            ) : null}
            {best ? (
              <ReferenceDot x={best.label} y={best.value} r={4} fill="var(--color-card)" stroke="var(--color-success)" strokeWidth={2} />
            ) : null}
            {worst ? <ReferenceDot x={worst.label} y={worst.value} r={4} shape={WorstMark} /> : null}
            <ChartTooltip cursor={{ stroke: "var(--color-muted-foreground)", strokeWidth: 1 }} content={<MonthTip trend={trend} />} />
          </ComposedChart>
        </ChartContainer>

        {/* The chart's key as facts (owner, 2026-12-16: the one-line key had no hierarchy):
            each mark names its figure, the figure reads large, its month small beneath. */}
        <Facts
          facts={[
            band && usual ? { mark: "usual" as const, label: "Usual", value: usual, when: `Year to ${shown(trend).label}` } : null,
            /* "Today" when today is the best or worst reading (owner, 2026-12-17), so the
               rail's "Highest of the year" reads as that mark on the chart. */
            best ? { mark: "best" as const, label: "Best", value: amount(trend, best.value), when: best.today ? "Today" : best.full } : null,
            worst ? { mark: "worst" as const, label: "Worst", value: amount(trend, worst.value), when: worst.today ? "Today" : worst.full } : null,
          ]}
        />
        {partial ? (
          <p className="flex items-center gap-2 text-caption text-muted-foreground tabular-nums">
            <KeyMark mark="partial" />
            {end.label}: {end.today ? "month not over" : "part of the month"}, not judged
          </p>
        ) : null}

        {/* The wrapper is what hides it: a table will not shrink to sr-only's 1px, and a long
            label then widens the page on a phone. */}
        <div className="sr-only">
          <table>
            <caption>{trend.label} by month</caption>
            <thead>
              <tr>
                <th scope="col">Month</th>
                <th scope="col">{trend.label}</th>
              </tr>
            </thead>
            <tbody>
              {trend.months.map((m) => (
                <tr key={m.label}>
                  <th scope="row">
                    {m.full}
                    {m.partial ? ", so far" : m.today ? ", today" : ""}
                  </th>
                  <td>
                    {amount(trend, m.value)}
                    {m.parts ? `, ${m.parts}` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </figure>
    </div>
  );
}

/** The worst month's mark: a square, so it reads apart from the best month's circle. */
function WorstMark({ cx, cy }: { cx?: number; cy?: number }) {
  if (cx === undefined || cy === undefined) return <g />;
  return <rect x={cx - 4} y={cy - 4} width={8} height={8} fill="var(--color-card)" stroke="var(--color-destructive)" strokeWidth={2} />;
}

type Mark = "usual" | "best" | "worst" | "partial";
type Fact = { mark: Mark; label: string; value: string; when: string };
/* Best in green, worst in red, the usual range in the info blue: neither good nor bad (owner,
   2026-12-16/17). The circle and square still tell best and worst apart without colour. */
const FACT_INK: Partial<Record<Mark, string>> = { usual: "text-info-ink", best: "text-success-ink", worst: "text-destructive-ink" };
const COLUMNS: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3" };

/** The key's facts side by side in a bordered row; a fact the measure lacks is left out. */
function Facts({ facts }: { facts: (Fact | null)[] }) {
  const list = facts.filter((f): f is Fact => f !== null);
  if (!list.length) return null;
  return (
    <dl className={cn("grid min-w-0 divide-x divide-hairline rounded-lg border border-hairline", COLUMNS[list.length])}>
      {list.map((f) => (
        <div key={f.mark} className="flex min-w-0 flex-col gap-0.5 px-3 py-2.5 sm:px-4 sm:py-3">
          <dt className="flex min-w-0 items-center gap-2 text-caption text-muted-foreground">
            <KeyMark mark={f.mark} />
            {f.label}
          </dt>
          <dd className={cn("text-title-s font-semibold tabular-nums", FACT_INK[f.mark])}>{f.value}</dd>
          <dd className="text-caption text-muted-foreground tabular-nums">{f.when}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A mark as the chart draws it. */
function KeyMark({ mark }: { mark: Mark }) {
  return (
    <svg aria-hidden width="20" height="10" viewBox="0 0 20 10" className="shrink-0 overflow-visible">
      {mark === "usual" ? (
        <rect x="0" y="0" width="20" height="10" rx="2" fill="var(--color-info-muted)" stroke="var(--color-info)" />
      ) : mark === "partial" ? (
        <line x1="0" x2="20" y1="5" y2="5" stroke="var(--color-chart-1)" strokeWidth="2.25" strokeDasharray="4 4" />
      ) : mark === "best" ? (
        <circle cx="10" cy="5" r="4" fill="var(--color-card)" stroke="var(--color-success)" strokeWidth="2" />
      ) : (
        <rect x="6" y="1" width="8" height="8" fill="var(--color-card)" stroke="var(--color-destructive)" strokeWidth="2" />
      )}
    </svg>
  );
}

/** The crosshair's month: its name, its value and, for clearance, what went into it. */
function MonthTip({ active, payload, trend }: { active?: boolean; payload?: { payload?: Row }[]; trend: CourtTrend }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="flex min-w-40 flex-col gap-1 rounded-lg border border-border bg-popover px-3 py-2.5 text-popover-foreground shadow-overlay">
      <span className="text-caption text-muted-foreground">
        {row.month.full}
        {row.month.partial ? " · so far" : row.month.today ? " · today" : ""}
      </span>
      <span className="text-body font-semibold tabular-nums">{amount(trend, row.value)}</span>
      {row.month.parts ? <span className="text-caption text-muted-foreground tabular-nums">{row.month.parts}</span> : null}
    </div>
  );
}
