/**
 * The role dashboards (dashboard map, board 4, "Rough layout, by role", 2026-12-15): one
 * page per court seat, in three layers. Court health is the shared numbers (Read). My
 * lists are the cases this seat acts on (Act). Explore is the deeper charts (Read).
 *
 * The seat decides the page, and Read/Act decides the order on it. Staff who open the
 * dashboard daily (CMO/FSO, bench clerk; 11 Nov call with Satya) land on their lists, with
 * court health shrunk to one line. The magistrate lands on the numbers, then only the cases
 * that need a judge.
 *
 * Served at `/employee`, the rail's Dashboard row (owner, 2026-12-15); the previous dashboard
 * stays at `/employee/dashboard-v3`. Everything is read on today from the generated court
 * (`court-docket.ts`), so a count here agrees with the same count on `/employee`.
 */
import type { CourtRole } from "./content";
import { COVER_BACK_DAYS, coverNotBack, coverNotSubmitted, holdsCmoView, summonsWithoutUpdate, unpaidProcess } from "./cmo-view";
import {
  COURT_LIMITS,
  DAY_MS,
  courtMeasures,
  daysBetween,
  daysInStage,
  gapHistogram,
  monthKey,
  monthShortLabel,
  monthStart,
  STAGES,
  stageByKey,
  UNCONTESTED,
  type CourtDocket,
  type DocketCase,
  type ProcessAverage,
  type StageKey,
} from "./court-docket";
import { filedAndClosed, formatDayShort, OLD_CASE_DAYS, outcomesIn, processAveragesIn, todoLists, waitingOnProcess, type Outcomes } from "./court-flow";
import { forYouListHref, type ForYouListId } from "./for-you-lists";
import { formatCount } from "./register-rows";
import {
  farOffCases,
  judgmentMonths,
  registerMonths,
  reservedForJudgment,
  silentCases,
  undatedCases,
  type RegisterMonth,
} from "./magistrate-view";

/* ------------------------------------------------------------------ seats */

export type DashboardSeat = "magistrate" | "bench-clerk" | "cmo";

/** The role page a seat lands on, or `null` for a seat that has none yet (typist, post officer). */
export function dashboardSeat(role: CourtRole): DashboardSeat | null {
  if (role === "magistrate") return "magistrate";
  if (role === "bench-clerk") return "bench-clerk";
  if (holdsCmoView(role)) return "cmo";
  return null;
}

/* ---------------------------------------------------------- court health */

export type HealthId =
  | "pending"
  | "old"
  | "disposalRate"
  | "timeToDisposal"
  | "judgments"
  | "hearingGap"
  | "onProcess"
  | "toPay"
  | "toDeliver";

export type HealthStat = {
  id: HealthId;
  label: string;
  /** The figure shown at rest. */
  value: number;
  unit: "cases" | "days" | "%";
  /** Oldest first, one point a month; the last point is `value`. */
  series: number[];
  seriesLabels: string[];
  /** Against the point before, or `null` when there is nothing to compare. */
  change: number | null;
  /** Which way is good news: fewer pending cases is better, a higher disposal rate is. */
  better: "up" | "down";
  /** What the value is read on: "today", "November". */
  caption: string;
};

/** An old case, as the rest of the dashboard counts one (`OLD_CASE_DAYS`, six months). */
const OLD_DAYS = OLD_CASE_DAYS;
const HEALTH_MONTHS = 12;

/** Open on the day `end`: filed by then, not yet disposed or moved to long pending. */
const openOn = (c: DocketCase, end: number) =>
  c.filed <= end && !(c.disposal && c.disposal.date <= end) && !(c.longPendingAt !== null && c.longPendingAt <= end);

/** The last `n` complete months, oldest first, as month keys. */
function completeMonths(docket: CourtDocket, n: number): number[] {
  const now = monthKey(docket.today);
  return Array.from({ length: n }, (_, i) => now - n + i);
}

const monthEnd = (key: number) => monthStart(key + 1) - DAY_MS;

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function lastChange(series: number[]): number | null {
  return series.length < 2 ? null : series[series.length - 1] - series[series.length - 2];
}

/**
 * The five shared numbers, each with a year of monthly points behind it. Stocks (pending,
 * old) are read today against the end of last month; flows (disposal rate, time to
 * disposal) on the last complete month against the month before, so a month is never
 * compared while it is still running. Judgments are this month so far, against the
 * magistrate's own target.
 */
export function courtHealth(docket: CourtDocket, target: number | null): Record<HealthId, HealthStat> {
  const { today } = docket;
  const now = monthKey(today);
  const months = completeMonths(docket, HEALTH_MONTHS - 1);
  const ends = [...months.map(monthEnd), today];
  const stockLabels = [...months.map(monthShortLabel), "Today"];

  const pendingAt = (end: number) =>
    docket.cases.filter((c) => openOn(c, end) && c.registeredAt !== null && c.registeredAt <= end).length;
  const oldAt = (end: number) => docket.cases.filter((c) => openOn(c, end) && c.filed <= end - OLD_DAYS * DAY_MS).length;

  const pending = ends.map(pendingAt);
  const old = ends.map(oldAt);

  const flowMonths = completeMonths(docket, HEALTH_MONTHS);
  const flowLabels = flowMonths.map(monthShortLabel);
  const rate = flowMonths.map((k) => {
    const { filed, closed } = filedAndClosed(docket, { from: monthStart(k), to: monthEnd(k) });
    return filed ? Math.round((closed / filed) * 100) : 0;
  });
  const toDisposal = flowMonths.map((k) =>
    median(
      docket.cases
        .filter((c) => c.disposal !== null && monthKey(c.disposal.date) === k)
        .map((c) => daysBetween(c.filed, c.disposal!.date)),
    ),
  );
  const judgments = judgmentMonths(docket, HEALTH_MONTHS - 1);
  const lastMonth = monthShortLabel(now - 1);

  /* The daily seats' own numbers (2026-12-15): how far apart hearings are posted, how many
     cases wait on process, and how long process takes to pay for and to deliver. */
  const hearingGap = flowMonths.map((k) =>
    median(docket.gapLog.filter((g) => monthKey(g.date) === k).map((g) => g.days)),
  );
  const onProcess = ends.map((end) => waitingOnProcess(docket, end));
  const process = flowMonths.map((k) => processAveragesIn(docket, { from: monthStart(k), to: monthEnd(k) }));
  const toPay = process.map((p) => Math.round(p.toPayment ?? 0));
  const toDeliver = process.map((p) => Math.round(p.toDelivery ?? 0));

  return {
    pending: {
      id: "pending",
      label: "Pending ST and CMP",
      value: pending[pending.length - 1],
      unit: "cases",
      series: pending,
      seriesLabels: stockLabels,
      change: lastChange(pending),
      better: "down",
      caption: "today",
    },
    old: {
      id: "old",
      label: "Pending over 6 months",
      value: old[old.length - 1],
      unit: "cases",
      series: old,
      seriesLabels: stockLabels,
      change: lastChange(old),
      better: "down",
      caption: "today",
    },
    disposalRate: {
      id: "disposalRate",
      label: "Closed for every 100 filed",
      value: rate[rate.length - 1],
      unit: "%",
      series: rate,
      seriesLabels: flowLabels,
      change: lastChange(rate),
      better: "up",
      caption: lastMonth,
    },
    timeToDisposal: {
      id: "timeToDisposal",
      label: "Median days to disposal",
      value: toDisposal[toDisposal.length - 1],
      unit: "days",
      series: toDisposal,
      seriesLabels: flowLabels,
      change: lastChange(toDisposal),
      better: "down",
      caption: lastMonth,
    },
    judgments: {
      id: "judgments",
      label: "Judgments",
      value: judgments[judgments.length - 1].value,
      unit: "cases",
      series: judgments.map((j) => j.value),
      seriesLabels: judgments.map((j) => (j.partial ? "This month" : monthShortLabel(j.month))),
      change: null,
      better: "up",
      caption: target === null ? "this month" : `this month · target ${target}`,
    },
    hearingGap: {
      id: "hearingGap",
      label: "Median days between hearings",
      value: hearingGap[hearingGap.length - 1],
      unit: "days",
      series: hearingGap,
      seriesLabels: flowLabels,
      change: lastChange(hearingGap),
      better: "down",
      caption: lastMonth,
    },
    onProcess: {
      id: "onProcess",
      label: "Cases waiting on process",
      value: onProcess[onProcess.length - 1],
      unit: "cases",
      series: onProcess,
      seriesLabels: stockLabels,
      change: lastChange(onProcess),
      better: "down",
      caption: "today",
    },
    toPay: {
      id: "toPay",
      label: "Average days to pay",
      value: toPay[toPay.length - 1],
      unit: "days",
      series: toPay,
      seriesLabels: flowLabels,
      change: lastChange(toPay),
      better: "down",
      caption: lastMonth,
    },
    toDeliver: {
      id: "toDeliver",
      label: "Average days to deliver",
      value: toDeliver[toDeliver.length - 1],
      unit: "days",
      series: toDeliver,
      seriesLabels: flowLabels,
      change: lastChange(toDeliver),
      better: "down",
      caption: lastMonth,
    },
  };
}

/* ------------------------------------------------------------- my lists */

export type ListId =
  | "oldest"
  | "ready"
  | "silent"
  | "far"
  | "undated"
  | "overdue"
  | "hearingSoon"
  | "undelivered"
  | "unpaid"
  | "summons"
  | "byOffice"
  | "mismatch"
  | "coverNotSubmitted"
  | "coverNotBack";

export type ListRow = {
  key: string;
  /** The case itself, so a row can open in the shared case list. */
  case: DocketCase;
  caseNumber: string;
  title: string;
  /** The list's one figure for the case, in days. */
  days: number;
  /** A word on what the days are about, where the list mixes kinds: "Summons", "Bail". */
  note?: string;
};

export type DashList = {
  id: ListId;
  title: string;
  /** What puts a case on the list. */
  rule: string;
  /** What the seat does with each case. */
  next: string;
  /** What the row's days count. */
  daysLabel: string;
  /** `null`: DRISTI does not record what the list needs yet. */
  rows: ListRow[] | null;
  /** Why the rows are missing, when `rows` is `null`. */
  missing?: string;
  /** The list's full page, where one exists already (the For you lists). */
  href?: string;
  /** Rows run soonest first (days until something), so fewer days is more urgent. */
  soonestFirst?: boolean;
};

const row = (c: DocketCase, days: number, note?: string, key?: string): ListRow => ({
  key: key ?? String(c.id),
  case: c,
  caseNumber: c.caseNumber,
  title: c.title,
  days,
  note,
});

const FOR_YOU: Partial<Record<ListId, ForYouListId>> = {
  ready: "reserved",
  undated: "undated",
  far: "far",
  silent: "silent",
  unpaid: "unpaid",
  summons: "summons",
  coverNotSubmitted: "coverNotSubmitted",
  coverNotBack: "coverNotBack",
  hearingSoon: "hearingSoon",
  undelivered: "undelivered",
  overdue: "overdue",
};

/** One list, read on today. Rows are worst first. */
export function dashList(id: ListId, docket: CourtDocket): DashList {
  const { today } = docket;
  const m = courtMeasures(docket);
  const href = FOR_YOU[id] ? forYouListHref(FOR_YOU[id]) : undefined;
  const limits = COURT_LIMITS;
  switch (id) {
    case "oldest":
      return {
        id,
        title: "Pending over 6 months",
        rule: "Pending, filed more than six months ago, oldest first",
        next: "List the case on priority",
        daysLabel: "In court",
        rows: m.pending
          .filter((c) => daysBetween(c.filed, today) > OLD_DAYS)
          .sort((a, b) => a.filed - b.filed)
          .map((c) => row(c, daysBetween(c.filed, today), c.stage ? stageByKey(c.stage).label : undefined)),
      };
    case "ready":
      return {
        id,
        title: "Reserved for judgment",
        rule: "In the judgment stage",
        next: "Deliver the judgment",
        daysLabel: "Waiting",
        rows: reservedForJudgment(docket).map((r) => row(r.case, r.days)),
        href,
      };
    case "silent":
      return {
        id,
        title: "Silent cases",
        rule: `Nothing on the case for over ${limits.silentDays} days`,
        next: "Check whether it was settled, and close it",
        daysLabel: "Silent",
        rows: silentCases(docket).map((r) => row(r.case, r.days, r.what)),
        href,
      };
    case "far":
      return {
        id,
        title: "Next date far off",
        rule: "Listed more than twice the usual gap for its stage",
        next: "Bring the date forward",
        daysLabel: "Past usual gap",
        rows: farOffCases(docket)
          .map((r) => row(r.case, r.gap - r.usual, r.case.stage ? stageByKey(r.case.stage).label : undefined))
          .sort((a, b) => b.days - a.days),
        href,
      };
    case "undated":
      return {
        id,
        title: "No next hearing date",
        rule: "Registered and pending, with no date",
        next: "Give the case a date",
        daysLabel: "Since last hearing",
        rows: undatedCases(docket).map((r) => row(r.case, r.days)),
        href,
      };
    case "overdue":
      return {
        id,
        title: "Past a stage's limit",
        rule: STAGES.map((s) => `${s.label} ${limits.stages[s.key]}`).join(" · ") + " days",
        next: "Move the case to its next step",
        daysLabel: "In stage",
        rows: STAGES.flatMap((s) => m.overdue[s.key].map((c) => row(c, daysInStage(c, today), s.label))).sort(
          (a, b) => b.days - a.days,
        ),
        href,
      };
    case "hearingSoon": {
      const process = todoLists(docket).find((l) => l.id === "process");
      /* What is pending on each case: "Summons, not served". */
      const pending = new Map<number, string[]>();
      for (const x of m.hearingSoon) {
        const said = `${x.process.type}, ${x.process.paid === null ? "unpaid" : "not served"}`;
        pending.set(x.case.id, [...(pending.get(x.case.id) ?? []), said]);
      }
      return {
        id,
        title: `Process pending, hearing in ${limits.process.hearingWithinDays} days`,
        rule: "Process not paid or not served, and a hearing coming up",
        next: "Chase the process before the date",
        daysLabel: "To hearing",
        soonestFirst: true,
        /* Soonest hearing first: the one about to be lost. */
        rows: (process?.rows ?? []).map((r) => row(r.case, r.days, pending.get(r.case.id)?.join("; "))),
        href,
      };
    }
    case "undelivered":
      return {
        id,
        title: `Undelivered over ${limits.process.deliveryPendingDays} days`,
        rule: `Paid for more than ${limits.process.deliveryPendingDays} days ago, not delivered`,
        next: "Follow up with post, police or e-delivery",
        daysLabel: "Since paid",
        rows: m.deliveryPending
          .map((x) => row(x.case, daysBetween(x.process.paid!, today), x.process.type, `${x.case.id}-${x.process.type}`))
          .sort((a, b) => b.days - a.days),
        href,
      };
    case "unpaid":
      return {
        id,
        title: `Payment not made over ${limits.process.paymentPendingDays} days`,
        rule: `Process issued more than ${limits.process.paymentPendingDays} days ago, not paid`,
        next: "Remind the party to pay",
        daysLabel: "Unpaid",
        rows: unpaidProcess(docket).map((r) => row(r.case, r.days, r.process.type, `${r.case.id}-${r.process.type}`)),
        href,
      };
    case "summons":
      return {
        id,
        title: "Summons with no update",
        rule: "Sent more than 7 days ago, no status since",
        next: "Ask for the delivery status",
        daysLabel: "Since sent",
        rows: summonsWithoutUpdate(docket).map((r) => row(r.case, r.days, undefined, `${r.case.id}-${r.process.type}`)),
        href,
      };
    case "byOffice":
      return {
        id,
        title: "Overdue summons by police station",
        rule: "Undelivered summons, grouped by the office holding them",
        next: "Call the station or post office",
        daysLabel: "Since paid",
        rows: null,
        missing: "DRISTI doesn't record which station or post office a summons went to.",
      };
    case "mismatch":
      return {
        id,
        title: "Register mismatches",
        rule: "DRISTI and the paper register disagree",
        next: "Correct the entry",
        daysLabel: "",
        rows: null,
        missing: "The paper registers aren't in DRISTI to compare against.",
      };
    /* Covers are demo data: the docket records none (`cmo-view.ts`, owner 2026-12-17). */
    case "coverNotSubmitted":
      return {
        id,
        title: "Paid, cover not submitted",
        rule: "Process paid for, cover not handed in",
        next: "Ask the party for the cover",
        daysLabel: "Since paid",
        rows: coverNotSubmitted(docket).map((r) => row(r.case, r.days, r.process.type, `${r.case.id}-${r.process.type}`)),
        href,
      };
    case "coverNotBack":
      return {
        id,
        title: `Cover not back, hearing in ${COVER_BACK_DAYS} days`,
        rule: `Cover not returned ${COVER_BACK_DAYS} days before the hearing`,
        next: "Chase the cover",
        daysLabel: "Since sent",
        rows: coverNotBack(docket).map((r) => row(r.case, r.days, r.process.type, `${r.case.id}-${r.process.type}`)),
        href,
      };
  }
}

/* --------------------------------------------------------------- explore */

export type ExploreId =
  | "stages"
  | "gaps"
  | "judgments"
  | "flow"
  | "methods"
  | "processTimes"
  | "registers"
  /* Month by month, from the key numbers' own series. */
  | "pendingTrend"
  | "gapTrend"
  | "processTrend"
  | "onProcessTrend";

export type ChartPoint = { label: string; value: number; compare?: number; /** The month key, on monthly points. */ month?: number };

export function stageCounts(docket: CourtDocket): ChartPoint[] {
  const m = courtMeasures(docket);
  return STAGES.map((s) => ({ label: s.label, value: m.byStage[s.key].length }));
}

export function gapSpread(docket: CourtDocket): ChartPoint[] {
  return gapHistogram(docket, "all").map((b) => ({ label: b.short, value: b.value }));
}

export function judgmentsByMonth(docket: CourtDocket): ChartPoint[] {
  return judgmentMonths(docket, HEALTH_MONTHS - 1).map((j) => ({
    label: j.partial ? "Now" : monthShortLabel(j.month),
    value: j.value,
  }));
}

/** Cases closed (value) against cases filed (compare), month by month. */
export function filedAgainstClosed(docket: CourtDocket): ChartPoint[] {
  return completeMonths(docket, HEALTH_MONTHS).map((k) => {
    const { filed, closed } = filedAndClosed(docket, { from: monthStart(k), to: monthEnd(k) });
    return { label: monthShortLabel(k), value: closed, compare: filed, month: k };
  });
}

const METHOD_ORDER: (keyof Omit<Outcomes, "early">)[] = [
  "Convicted",
  "Acquitted",
  "Settled",
  "Withdrawn",
  "Dismissed",
  "Returned",
  "toLongPending",
];

/** How cases closed over the last 12 complete months. */
export function closedByMethod(docket: CourtDocket): ChartPoint[] {
  const months = completeMonths(docket, HEALTH_MONTHS);
  const o = outcomesIn(docket, { from: monthStart(months[0]), to: monthEnd(months[months.length - 1]) });
  return METHOD_ORDER.map((k) => ({ label: k === "toLongPending" ? "To LPR" : k, value: o[k] }));
}

export function processTimes(docket: CourtDocket): ProcessAverage[] {
  return courtMeasures(docket).processAverages;
}

export function recentRegisters(docket: CourtDocket): RegisterMonth[] {
  return registerMonths(docket, 5);
}

/* ---------------------------------------------------------------- layout */

export type ListGroup = {
  title: string | null;
  lists: ListId[];
  /** Tables read beside the group's lists in a seat's work queue: the clerk's registers. */
  tables?: ExploreId[];
};

export type SeatLayout = {
  /** How the seat lands: on its lists (daily staff) or on the numbers (the magistrate). */
  lands: "lists" | "numbers";
  health: HealthId[];
  listsTitle: string;
  groups: ListGroup[];
  explore: ExploreId[];
};

export const SEAT_LAYOUT: Record<DashboardSeat, SeatLayout> = {
  cmo: {
    lands: "lists",
    health: ["toPay", "toDeliver", "onProcess", "pending"],
    listsTitle: "Your lists",
    /* Process first: payment and delivery decide whether the next hearing is held. */
    groups: [
      { title: "Process", lists: ["unpaid", "summons", "byOffice", "coverNotSubmitted", "coverNotBack"] },
      { title: "Cases", lists: ["silent", "undated"] },
    ],
    /* The key numbers' chart carries each one's year, so no trend repeats it here. */
    explore: ["processTrend", "processTimes"],
  },
  "bench-clerk": {
    lands: "lists",
    health: ["pending", "old", "hearingGap", "onProcess"],
    listsTitle: "Your lists",
    /* The note's sections A–D, ordered by how soon a case is lost (2026-12-15): process
       with a hearing coming up first, the register check last. The registers table is the
       check itself, so it sits in the queue beside the mismatch list it stands in for. */
    groups: [
      { title: "Process", lists: ["hearingSoon", "undelivered", "unpaid", "undated"] },
      { title: "Hearings", lists: ["far"] },
      { title: "Running late", lists: ["overdue", "silent"] },
      { title: "Registers", lists: ["mismatch"], tables: ["registers"] },
    ],
    explore: ["stages", "gaps", "processTimes"],
  },
  magistrate: {
    lands: "numbers",
    health: ["pending", "disposalRate", "old", "timeToDisposal", "judgments"],
    listsTitle: "Needs your decision",
    groups: [{ title: null, lists: ["ready", "oldest", "silent", "far", "undated"] }],
    explore: ["flow", "stages", "methods", "judgments", "gaps"],
  },
};

/* ------------------------------------------------- For you rail (round 4, B) */

/**
 * Round 4, option B (owner, 2026-12-16: "build B with those changes"): the court's shared
 * numbers in the main column, the seat's own lists in a rail beside them.
 *
 * Each seat's lists follow note 1.2, grouped by what the seat does about them. A list DRISTI
 * does not record yet (covers, the paper registers, the office holding a summons) has no
 * row, and neither does an empty one: it comes back with its first case. Reserved for
 * judgment is the magistrate's, read under the judgments target rather than in a group.
 */
export const RAIL_GROUPS: Record<DashboardSeat, { title: string; lists: ListId[] }[]> = {
  magistrate: [
    { title: "Hearings", lists: ["undated", "far"] },
    { title: "Running late", lists: ["silent"] },
  ],
  "bench-clerk": [
    { title: "Process", lists: ["hearingSoon", "undelivered", "unpaid"] },
    { title: "Hearings", lists: ["undated", "far"] },
    { title: "Running late", lists: ["overdue", "silent"] },
  ],
  cmo: [
    { title: "Process", lists: ["unpaid", "summons"] },
    { title: "Hearings", lists: ["undated"] },
    { title: "Running late", lists: ["silent"] },
  ],
};

/** A case with no next date for longer than this is urgent: two weeks, as on the round 4 boards. */
const UNDATED_URGENT_DAYS = 14;
/** A hearing this close with process still pending is urgent. */
const HEARING_URGENT_DAYS = 3;

const days = (n: number) => `${formatCount(n)} ${n === 1 ? "day" : "days"}`;

export type StripTile = {
  list: DashList;
  rows: ListRow[];
  /** The part of the list that cannot wait, or `null` when none of it is urgent. */
  urgent: { count: number; label: string } | null;
  /** The list's worst case, said when nothing is urgent. */
  worst: string;
};

function hearingWithin(c: DocketCase, today: number, within: number): boolean {
  return c.nextHearing !== null && c.nextHearing >= today && daysBetween(today, c.nextHearing) <= within;
}

/** A list as a tile: its size, what in it is urgent, and its worst case. */
export function stripTile(list: DashList, docket: CourtDocket): StripTile {
  const rows = list.rows ?? [];
  const { today } = docket;
  const most = rows.length ? Math.max(...rows.map((r) => r.days)) : 0;
  const least = rows.length ? Math.min(...rows.map((r) => r.days)) : 0;
  const soon = COURT_LIMITS.process.hearingWithinDays;
  const flag = (count: number, label: string) => (count ? { count, label: `${formatCount(count)} ${label}` } : null);
  switch (list.id) {
    case "ready": {
      const limit = COURT_LIMITS.stages.judgement;
      return { list, rows, urgent: flag(rows.filter((r) => r.days > limit).length, `past ${limit} days`), worst: `${days(most)} waiting` };
    }
    case "undated":
      return {
        list,
        rows,
        urgent: flag(rows.filter((r) => r.days > UNDATED_URGENT_DAYS).length, `over ${UNDATED_URGENT_DAYS} days`),
        worst: `${days(most)} since last hearing`,
      };
    case "hearingSoon":
      return {
        list,
        rows,
        urgent: flag(rows.filter((r) => r.days <= HEARING_URGENT_DAYS).length, `within ${HEARING_URGENT_DAYS} days`),
        worst: least === 0 ? "Hearing today" : least === 1 ? "Hearing tomorrow" : `Hearing in ${days(least)}`,
      };
    case "unpaid":
    case "undelivered":
    case "summons": {
      const worst = { unpaid: "unpaid", undelivered: "since paid", summons: "since sent" }[list.id];
      return {
        list,
        rows,
        urgent: flag(rows.filter((r) => hearingWithin(r.case, today, soon)).length, `with a hearing in ${soon} days`),
        worst: `${days(most)} ${worst}`,
      };
    }
    case "far":
      return { list, rows, urgent: null, worst: `${days(most)} past the usual gap` };
    case "overdue":
      return { list, rows, urgent: null, worst: `${days(most)} in stage` };
    case "silent":
      return { list, rows, urgent: null, worst: `${days(most)} silent` };
    default:
      return { list, rows, urgent: null, worst: `Longest ${days(most)}` };
  }
}

/** A list as a row, or `null` when it is empty or not recorded. */
export function railItem(id: ListId, docket: CourtDocket): StripTile | null {
  const list = dashList(id, docket);
  return list.rows && list.rows.length ? stripTile(list, docket) : null;
}

/** The seat's groups, in the rail's order: only lists with cases in them, only groups with a list. */
export function railGroups(seat: DashboardSeat, docket: CourtDocket): { title: string; items: StripTile[] }[] {
  return RAIL_GROUPS[seat]
    .map((g) => ({ title: g.title, items: g.lists.map((id) => railItem(id, docket)).filter((t): t is StripTile => t !== null) }))
    .filter((g) => g.items.length > 0);
}

/** Contested judgments this month so far, where the month ends at this rate, and last month. */
export function judgmentPace(docket: CourtDocket): { now: number; pace: number; lastMonth: number; dayOfMonth: number; daysInMonth: number } {
  const { today } = docket;
  const key = monthKey(today);
  const from = monthStart(key);
  const dayOfMonth = daysBetween(from, today) + 1;
  const daysInMonth = daysBetween(from, monthStart(key + 1));
  const months = judgmentMonths(docket, 1);
  const now = months[months.length - 1].value;
  const lastMonth = months.length > 1 ? months[months.length - 2].value : 0;
  return { now, pace: Math.round((now / dayOfMonth) * daysInMonth), lastMonth, dayOfMonth, daysInMonth };
}

export type CourtSummary = {
  pending: { value: number; change: number | null; series: number[]; since: string; st: number; cmp: number };
  /** The last 12 complete months. */
  year: { filed: number; closed: number; disposed: number; contested: number; uncontested: number };
  /** Median days from filing to disposal over the same months. */
  medianDays: { all: number; contested: number; uncontested: number };
  /** Registered pending cases by days since filing, oldest first: up to 3 months, 3 to 6, over 6. */
  ages: Record<"young" | "middle" | "old", { case: DocketCase; days: number }[]>;
  stages: { key: StageKey; label: string; within: number; past: number }[];
  pastLimit: number;
};

/** Up to this many days since filing reads as "up to 3 months". */
const THREE_MONTHS_DAYS = 91;

/** The court's own numbers, the same for every seat. */
export function courtSummary(docket: CourtDocket): CourtSummary {
  const { today } = docket;
  const health = courtHealth(docket, null);
  const now = monthKey(today);
  const months = completeMonths(docket, HEALTH_MONTHS);
  const year = { from: Math.max(docket.start, monthStart(months[0])), to: monthEnd(months[months.length - 1]) };
  const { filed, closed } = filedAndClosed(docket, year);
  const disposed = docket.cases.filter((c) => c.disposal !== null && c.disposal.date >= year.from && c.disposal.date <= year.to);
  const contested = disposed.filter((c) => !UNCONTESTED.has(c.disposal!.method));
  const uncontested = disposed.filter((c) => UNCONTESTED.has(c.disposal!.method));
  const toDisposal = (list: DocketCase[]) => median(list.map((c) => daysBetween(c.filed, c.disposal!.date)));

  const m = courtMeasures(docket);
  const registered = m.pending.filter((c) => c.registeredAt !== null);
  const ages: CourtSummary["ages"] = { young: [], middle: [], old: [] };
  for (const c of [...registered].sort((a, b) => a.filed - b.filed)) {
    const days = daysBetween(c.filed, today);
    ages[days <= THREE_MONTHS_DAYS ? "young" : days <= OLD_DAYS ? "middle" : "old"].push({ case: c, days });
  }
  const stages = STAGES.map((s) => {
    const past = m.overdue[s.key].length;
    return { key: s.key, label: s.label, within: m.byStage[s.key].length - past, past };
  });

  return {
    pending: {
      value: health.pending.value,
      change: health.pending.change,
      series: health.pending.series,
      since: formatDayShort(monthEnd(now - 1)),
      st: registered.filter((c) => c.stNumber !== null).length,
      cmp: registered.filter((c) => c.stNumber === null).length,
    },
    year: { filed, closed, disposed: disposed.length, contested: contested.length, uncontested: uncontested.length },
    medianDays: { all: toDisposal(disposed), contested: toDisposal(contested), uncontested: toDisposal(uncontested) },
    ages,
    stages,
    pastLimit: stages.reduce((sum, s) => sum + s.past, 0),
  };
}
