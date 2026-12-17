import { DAY_MS, daysBetween, monthKey, monthStart, type CourtDocket, type DocketCase } from "./court-docket";
import { filedAndClosed, OLD_CASE_DAYS, trendMonths, trendOpening, waitingOnProcess, type Period } from "./court-flow";
import { yearBand, type YearBand } from "./magistrate-dashboard";
import { formatCount } from "./register-rows";
import { courtHealth, type HealthId, type HealthStat } from "./role-dashboard";

/**
 * Trends on the magistrate's dashboard (Trends canvas, option B, owner 2026-12-16): each
 * measure month by month over a picked range, the last 12 months by default.
 *
 * A range covers its months whole; the last month is read up to the range's last day.
 * Stocks (pending, old, waiting on process) are read at each month end and, in a month the
 * range ends inside, on its last day; that reading is judged. Flows (clearance, time to
 * disposal, days between hearings, judgments) in such a month are drawn dashed and never
 * judged.
 *
 * The verdict is the overview cards' year band (owner, 2026-12-16; the cards themselves
 * were folded into Trends the same day): the latest judged reading
 * against the 12 readings up to it (`yearBand`), taken from before the range when the
 * range is shorter. The readings use the
 * same definitions as `courtHealth`, which the tests hold them to.
 */

/** The measures in the rail, in order: the old cards' order, then judgments. */
export const TREND_IDS: HealthId[] = ["pending", "old", "onProcess", "disposalRate", "timeToDisposal", "hearingGap", "judgments"];

/** Readings a verdict is made of: a year. */
const YEAR = 12;
/** Fewer judged readings than this give no verdict. */
const MIN_READINGS = 4;

export type TrendMonth = {
  /** The axis name: "Dec ’25", "Feb", "16 Dec". */
  label: string;
  /** The full name: "December 2025", "16 December 2026", "1–16 December 2026". */
  full: string;
  value: number;
  /** A flow's month not over: drawn dashed, never judged. */
  partial: boolean;
  /** A stock read on the range's last day rather than a month end. */
  onDay: boolean;
  /** That day is today. */
  today: boolean;
  /** What went into the month, where the measure has parts. */
  parts: string | null;
};

export type CourtTrend = {
  id: HealthId;
  label: string;
  unit: HealthStat["unit"];
  better: "up" | "down";
  months: TrendMonth[];
  /** Index of the latest judged month, or -1 when the range has none. */
  latest: number;
  /** The year band of the 12 readings up to `latest`; `null` with too few readings. */
  band: YearBand | null;
  /** Indexes of the best and worst judged months; `null` when every month is the same. */
  best: number | null;
  worst: number | null;
};

const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const yearOf = (key: number) => Math.floor(key / 12);
const short = (key: number) => MONTHS_LONG[key % 12].slice(0, 3);
const monthEnd = (key: number) => monthStart(key + 1) - DAY_MS;

/** A month on the axis: the first month and every January carry their year. */
function axisLabel(key: number, first: boolean): string {
  return first || key % 12 === 0 ? `${short(key)} ’${String(yearOf(key)).slice(2)}` : short(key);
}

/* The same definitions `courtHealth` reads its series with. */
const openOn = (c: DocketCase, end: number) =>
  c.filed <= end && !(c.disposal && c.disposal.date <= end) && !(c.longPendingAt !== null && c.longPendingAt <= end);
const isJudgment = (c: DocketCase) =>
  c.disposal !== null && (c.disposal.method === "Convicted" || c.disposal.method === "Acquitted");
function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

const STOCKS = new Set<HealthId>(["pending", "old", "onProcess"]);

/** One reading: a stock on day `end`; a flow over month `key` up to day `end`. */
function reading(docket: CourtDocket, id: HealthId, key: number, end: number): number {
  const inMonth = (t: number | null | undefined) => t !== null && t !== undefined && t >= monthStart(key) && t <= end;
  switch (id) {
    case "pending":
      return docket.cases.filter((c) => openOn(c, end) && c.registeredAt !== null && c.registeredAt <= end).length;
    case "old":
      return docket.cases.filter((c) => openOn(c, end) && c.filed <= end - OLD_CASE_DAYS * DAY_MS).length;
    case "disposalRate": {
      const { filed, closed } = filedAndClosed(docket, { from: monthStart(key), to: end });
      return filed ? Math.round((closed / filed) * 100) : 0;
    }
    case "timeToDisposal":
      return median(docket.cases.filter((c) => c.disposal !== null && inMonth(c.disposal.date)).map((c) => daysBetween(c.filed, c.disposal!.date)));
    case "onProcess":
      return waitingOnProcess(docket, end);
    case "hearingGap":
      return median(docket.gapLog.filter((g) => inMonth(g.date)).map((g) => g.days));
    case "judgments":
      return docket.cases.filter((c) => isJudgment(c) && inMonth(c.disposal!.date)).length;
    default:
      return 0;
  }
}

function clearanceParts(docket: CourtDocket, key: number, end: number): string {
  const { filed, closed } = filedAndClosed(docket, { from: monthStart(key), to: end });
  return `${closed} closed of ${filed} filed`;
}

/**
 * The pending count split by register (note 1.2 §1a, "Pending (CMP/ST)"; owner, 2026-12-17):
 * a case is on the ST register once cognizance is taken and on CMP until then, as the
 * register check counts them, so the two add up to the reading.
 */
export function pendingParts(docket: CourtDocket, end: number): { st: number; cmp: number } {
  let st = 0;
  let cmp = 0;
  for (const c of docket.cases) {
    if (!openOn(c, end) || c.registeredAt === null || c.registeredAt > end) continue;
    if (c.cognizanceAt !== null && c.cognizanceAt <= end) st++;
    else cmp++;
  }
  return { st, cmp };
}

const partsOf = (docket: CourtDocket, id: HealthId, key: number, end: number): string | null => {
  if (id === "disposalRate") return clearanceParts(docket, key, end);
  if (id === "pending") {
    const { st, cmp } = pendingParts(docket, end);
    return `ST ${formatCount(st)} · CMP ${formatCount(cmp)}`;
  }
  return null;
};

export function courtTrends(docket: CourtDocket, period: Period = trendOpening(docket)): CourtTrend[] {
  const meta = courtHealth(docket, null);
  const range = trendMonths(period);
  const lastEnd = Math.min(period.to, monthEnd(range.to));
  const cut = lastEnd < monthEnd(range.to);
  const day = new Date(lastEnd).getUTCDate();
  const firstKey = monthKey(docket.start);
  const keys: number[] = [];
  for (let k = range.from; k <= range.to; k++) keys.push(k);

  return TREND_IDS.map((id) => {
    const stat = meta[id];
    const stock = STOCKS.has(id);
    const endOf = (k: number) => (k === range.to ? lastEnd : monthEnd(k));

    const months: TrendMonth[] = keys.map((k, i) => {
      const value = reading(docket, id, k, endOf(k));
      const parts = partsOf(docket, id, k, endOf(k));
      if (k === range.to && cut) {
        const today = lastEnd === docket.today;
        return stock
          ? { label: `${day} ${short(k)}`, full: `${day} ${MONTHS_LONG[k % 12]} ${yearOf(k)}`, value, partial: false, onDay: true, today, parts }
          : { label: `1–${day} ${short(k)}`, full: `1–${day} ${MONTHS_LONG[k % 12]} ${yearOf(k)}`, value, partial: true, onDay: false, today, parts };
      }
      return { label: axisLabel(k, i === 0), full: `${MONTHS_LONG[k % 12]} ${yearOf(k)}`, value, partial: false, onDay: false, today: false, parts };
    });

    const latest = months.at(-1)?.partial ? months.length - 2 : months.length - 1;

    /* The year up to the latest judged reading, reaching back before the range if needed. */
    let band: YearBand | null = null;
    if (latest >= 0) {
      const lk = keys[latest];
      const series: number[] = [];
      for (let k = Math.max(firstKey, lk - YEAR + 1); k < lk; k++) series.push(reading(docket, id, k, monthEnd(k)));
      series.push(months[latest].value);
      if (series.length >= MIN_READINGS) band = yearBand({ ...stat, value: months[latest].value, series });
    }

    const judged = months.slice(0, latest + 1).map((m) => m.value);
    let hi = 0;
    let lo = 0;
    judged.forEach((v, i) => {
      if (v >= judged[hi]) hi = i;
      if (v <= judged[lo]) lo = i;
    });
    const flat = judged.length < 2 || judged[hi] === judged[lo];

    return {
      id,
      label: stat.label,
      unit: stat.unit,
      better: stat.better,
      months,
      latest,
      band,
      best: flat ? null : stat.better === "up" ? hi : lo,
      worst: flat ? null : stat.better === "up" ? lo : hi,
    };
  });
}
