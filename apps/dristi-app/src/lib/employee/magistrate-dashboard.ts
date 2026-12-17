/**
 * The magistrate's dashboard, version 1 (problem statement doc, Version 1 tab, 2026-12-16):
 * how the court is doing against its own year, then what needs the magistrate.
 *
 * Every number is read from the generated court (`court-docket.ts`) through the same
 * helpers the other dashboards use, so a count here agrees with the same count elsewhere.
 * This module only adds the readings the version 1 page draws and nothing else computes:
 * a year's usual band, days in stage by stage, how cases ended by quarter, and the spread
 * of the gaps between hearings.
 */
import {
  COURT_LIMITS,
  courtMeasures,
  DAY_MS,
  daysBetween,
  daysInStage,
  gapSummary,
  HEARING_STAGES,
  monthKey,
  monthShortLabel,
  monthStart,
  STAGES,
  type CourtDocket,
  type DisposalMethod,
  type DocketCase,
  type StageKey,
} from "./court-docket";
import { FOR_YOU_LISTS } from "./for-you-lists";
import { judgmentMonths } from "./magistrate-view";
import { courtHealth, dashList, type HealthId, type HealthStat, type ListRow } from "./role-dashboard";

/* ------------------------------------------------------------ the year's band */

/** The six numbers on the cards: three that pile up, then three about how the court moves. */
export const CARD_IDS: HealthId[] = ["pending", "old", "onProcess", "disposalRate", "timeToDisposal", "hearingGap"];

export type Verdict = "steady" | "highest" | "lowest" | "higher" | "lower" | "usual";

export const VERDICT_LABEL: Record<Verdict, string> = {
  steady: "Steady all year",
  highest: "Highest of the year",
  lowest: "Lowest of the year",
  higher: "Higher than usual",
  lower: "Lower than usual",
  usual: "Usual for the year",
};

export type YearBand = {
  stat: HealthStat;
  min: number;
  max: number;
  /** The usual range: the year without its outer sixth at each end (the middle 8 of 12 months). */
  low: number;
  high: number;
  verdict: Verdict;
  /** Good or bad news for the court, or neither. */
  tone: "good" | "bad" | "none";
};

/** A year that moves by less than this share of its middle value reads as steady. */
const STEADY_SPREAD = 0.12;

export function yearBand(stat: HealthStat): YearBand {
  const sorted = [...stat.series].sort((a, b) => a - b);
  const n = sorted.length;
  const trim = Math.floor(n / 6);
  const min = sorted[0] ?? 0;
  const max = sorted[n - 1] ?? 0;
  const low = sorted[trim] ?? min;
  const high = sorted[n - 1 - trim] ?? max;
  const mid = n ? (n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2) : 0;
  const now = stat.value;
  const steady = mid > 0 ? (max - min) / mid < STEADY_SPREAD : max === min;
  const up = now > high;
  const down = now < low;
  const verdict: Verdict = steady
    ? "steady"
    : now === max
      ? "highest"
      : now === min
        ? "lowest"
        : up
          ? "higher"
          : down
            ? "lower"
            : "usual";
  const moved = !steady && (up || down);
  const tone = !moved ? "none" : up === (stat.better === "up") ? "good" : "bad";
  return { stat, min, max, low, high, verdict, tone };
}

export function yearBands(docket: CourtDocket): YearBand[] {
  const health = courtHealth(docket, null);
  return CARD_IDS.map((id) => yearBand(health[id]));
}

/* ------------------------------------------------------------ stages */

export type StageSpread = {
  key: StageKey;
  label: string;
  cases: number;
  /** The stage's limit in days (provisional, note 1.2). */
  limit: number;
  past: number;
  /** Median days the stage's cases have been in it. */
  median: number;
  /** Days in stage where the slowest tenth of its cases begin. */
  slowest: number;
  /** The case that has waited longest in the stage; `null` when the stage is empty. */
  longest: { caseNumber: string; days: number } | null;
  /** Median days between two hearings in the stage, every gap on record; `null` where no hearing is held. */
  hearingGap: number | null;
};

/** The value at a share of the way along sorted values: 0.5 the median, 0.9 where the slowest tenth begins. */
export function quantile(sorted: number[], at: number): number {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(at * sorted.length))];
}

export function stageSpread(docket: CourtDocket): StageSpread[] {
  const m = courtMeasures(docket);
  return STAGES.map((s) => {
    const days = m.byStage[s.key].map((c) => daysInStage(c, docket.today)).sort((a, b) => a - b);
    const first = m.byStage[s.key].reduce<DocketCase | null>(
      (most, c) => (most === null || daysInStage(c, docket.today) > daysInStage(most, docket.today) ? c : most),
      null,
    );
    return {
      key: s.key,
      label: s.label,
      cases: days.length,
      limit: COURT_LIMITS.stages[s.key],
      past: m.overdue[s.key].length,
      median: quantile(days, 0.5),
      slowest: quantile(days, 0.9),
      longest: first ? { caseNumber: first.caseNumber, days: daysInStage(first, docket.today) } : null,
      hearingGap: s.key === "registration" ? null : stageGap(docket, s.key),
    };
  });
}

/** Median days between hearings in a stage, or across the stages that hold hearings; `null` with none on record. */
export function stageGap(docket: CourtDocket, stage: Exclude<StageKey, "registration"> | "all"): number | null {
  const g = gapSummary(docket, stage);
  return g.count ? g.median : null;
}

/* ------------------------------------------------------------ time between hearings */

/** How long the gaps between hearings run, read in four bands up to the long tail (note 1.2 §4 B). */
export const GAP_BANDS = [
  { key: "week", label: "7 days or less", lo: 0, hi: 7 },
  { key: "fortnight", label: "8–14 days", lo: 8, hi: 14 },
  { key: "month", label: "15–30 days", lo: 15, hi: 30 },
  { key: "longer", label: "Over 30 days", lo: 31, hi: Number.POSITIVE_INFINITY },
] as const;

export type GapBand = (typeof GAP_BANDS)[number]["key"];

export type GapSpreadRow = {
  key: Exclude<StageKey, "registration"> | "all";
  label: string;
  gaps: number;
  median: number | null;
  bands: Record<GapBand, number>;
};

/**
 * Every gap between two hearings on record, stage by stage and then all together (note 1.2,
 * bench clerk B: "aggregate, and by stage (frequency distribution)"). Each band counts gaps,
 * so a stage's bands add up to its gaps; the last band is the long tail the note says to read.
 */
export function gapSpread(docket: CourtDocket): GapSpreadRow[] {
  const row = (key: GapSpreadRow["key"], label: string, gaps: number[]): GapSpreadRow => ({
    key,
    label,
    gaps: gaps.length,
    median: stageGap(docket, key),
    bands: Object.fromEntries(GAP_BANDS.map((b) => [b.key, gaps.filter((g) => g >= b.lo && g <= b.hi).length])) as Record<GapBand, number>,
  });
  const stages = HEARING_STAGES.map((s) => row(s.key as Exclude<StageKey, "registration">, s.label, docket.gaps[s.key]));
  return [...stages, row("all", "All stages", HEARING_STAGES.flatMap((s) => docket.gaps[s.key]))];
}

/* ------------------------------------------------------------ how cases end */

export type EndingKey = "convicted" | "acquitted" | "settled" | "withdrawn" | "returned" | "dismissed" | "longPending";
export type EndingGroup = "contested" | "uncontested";

/**
 * The ways a case leaves, grouped as the statement of pendency counts them: contested
 * (a judgment) and uncontested. A move to the long pending register closes the case on
 * the dashboard but is not a disposal, so it sits apart, after the total.
 */
export const ENDINGS: { key: EndingKey; label: string; group: EndingGroup | null; methods: DisposalMethod[] }[] = [
  { key: "convicted", label: "Convicted", group: "contested", methods: ["Convicted"] },
  { key: "acquitted", label: "Acquitted", group: "contested", methods: ["Acquitted"] },
  { key: "settled", label: "Settled", group: "uncontested", methods: ["Settled"] },
  { key: "withdrawn", label: "Withdrawn", group: "uncontested", methods: ["Withdrawn"] },
  { key: "returned", label: "Returned", group: "uncontested", methods: ["Returned"] },
  { key: "dismissed", label: "Dismissed", group: "uncontested", methods: ["Dismissed"] },
  { key: "longPending", label: "Moved to the long pending register", group: null, methods: [] },
];

export const GROUP_LABEL: Record<EndingGroup, string> = { contested: "Contested", uncontested: "Uncontested" };

type Window = { from: number; to: number };
export type ClosedCase = { case: DocketCase; days: number };
type Closing = ClosedCase & { key: EndingKey };

/** Each closed case in a window as how it ended and the days from filing to that day. */
function closings(docket: CourtDocket, w: Window): Closing[] {
  const out: Closing[] = [];
  for (const c of docket.cases) {
    if (c.disposal && c.disposal.date >= w.from && c.disposal.date <= w.to) {
      const ending = ENDINGS.find((e) => e.methods.includes(c.disposal!.method));
      if (ending) out.push({ key: ending.key, case: c, days: daysBetween(c.filed, c.disposal.date) });
    }
    if (c.longPendingAt !== null && c.longPendingAt >= w.from && c.longPendingAt <= w.to) {
      out.push({ key: "longPending", case: c, days: daysBetween(c.filed, c.longPendingAt) });
    }
  }
  return out;
}

const monthEnd = (key: number) => monthStart(key + 1) - DAY_MS;

/** The middle value, the two middle ones averaged and rounded, as the rest of the dashboard reads a median. */
export function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export type EndingLine = {
  key: string;
  label: string;
  /** A group's subtotal, one way of ending inside it, the total disposed, or the move to long pending. */
  kind: "group" | "item" | "total" | "aside";
  /** Longest first, so the list opens on the slowest. */
  cases: ClosedCase[];
  /** Share of all disposals; `null` for what is not a disposal. */
  share: number | null;
  medianDays: number;
};
export type EndingQuarter = { label: string; disposed: number; shares: Record<EndingKey, number>; groupShares: Record<EndingGroup, number> };
export type Endings = { disposed: number; lines: EndingLine[]; quarters: EndingQuarter[] };

const pctOf = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

/**
 * How cases ended over the last 12 complete months: contested and uncontested with their
 * ways of ending under them, all disposed, then the move to long pending. Each line keeps
 * its cases so its count can open them. The quarters split disposals the same way.
 */
export function endings(docket: CourtDocket): Endings {
  const now = monthKey(docket.today);
  const first = now - 12;
  const all = closings(docket, { from: Math.max(docket.start, monthStart(first)), to: monthEnd(now - 1) });
  const disposed = all.filter((x) => x.key !== "longPending");
  const line = (key: string, label: string, kind: EndingLine["kind"], list: Closing[]): EndingLine => ({
    key,
    label,
    kind,
    cases: [...list].sort((a, b) => b.days - a.days).map(({ case: c, days }) => ({ case: c, days })),
    share: kind === "aside" ? null : pctOf(list.length, disposed.length),
    medianDays: median(list.map((x) => x.days)),
  });
  const lines: EndingLine[] = [];
  for (const group of ["contested", "uncontested"] as const) {
    const items = ENDINGS.filter((e) => e.group === group);
    lines.push(line(group, GROUP_LABEL[group], "group", disposed.filter((x) => items.some((e) => e.key === x.key))));
    for (const e of items) lines.push(line(e.key, e.label, "item", disposed.filter((x) => x.key === e.key)));
  }
  lines.push(line("disposed", "All disposed", "total", disposed));
  lines.push(line("longPending", "Moved to the long pending register", "aside", all.filter((x) => x.key === "longPending")));

  const quarters = [0, 1, 2, 3].map((q) => {
    const a = first + q * 3;
    const list = closings(docket, { from: Math.max(docket.start, monthStart(a)), to: monthEnd(a + 2) }).filter((x) => x.key !== "longPending");
    const shares = Object.fromEntries(ENDINGS.map((e) => [e.key, pctOf(list.filter((x) => x.key === e.key).length, list.length)])) as Record<
      EndingKey,
      number
    >;
    const inGroup = (g: EndingGroup) => list.filter((x) => ENDINGS.some((e) => e.key === x.key && e.group === g)).length;
    const groupShares = { contested: pctOf(inGroup("contested"), list.length), uncontested: pctOf(inGroup("uncontested"), list.length) };
    return { label: `${monthShortLabel(a)}–${monthShortLabel(a + 2)}`, disposed: list.length, shares, groupShares };
  });
  return { disposed: disposed.length, lines, quarters };
}

/* ------------------------------------------------------------ judgments */

export type JudgmentYear = {
  /** Twelve complete months, then this month so far. */
  months: { month: number; value: number; partial: boolean }[];
  /** The middle of the twelve complete months. */
  usual: number;
};

export function judgmentYear(docket: CourtDocket): JudgmentYear {
  const months = judgmentMonths(docket, 12);
  const done = months.filter((m) => !m.partial).map((m) => m.value).sort((a, b) => a - b);
  const n = done.length;
  const usual = n ? Math.floor(n % 2 ? done[(n - 1) / 2] : (done[n / 2 - 1] + done[n / 2]) / 2) : 0;
  return { months, usual };
}

/* ------------------------------------------------------------ needs you */

/** A case on a card, with what opening it leads to: the same place its row in the full list leads. */
export type NeedsRow = ListRow & { opens: string };

/* Worded as the For you lists word them (`for-you-lists.tsx`), so a case opens the same
   place from the card and from its list. */
const OPENS = {
  ready: "the case file, to write the judgment",
  far: "the case file",
  silent: "the case file",
  unpaid: "the payment task for this process",
  summons: "the case's process status",
  overdue: "the case file",
  undated: "the scheduling flow for this case",
} as const;

export type NeedsCard = {
  id:
    | "ready"
    | "far"
    | "silent"
    | "unpaid"
    | "summons"
    | "undated"
    | "coverNotSubmitted"
    | "coverNotBack"
    | "hearingSoon"
    | "undelivered"
    | "overdue";
  /** The list's name, small, over the count. */
  label: string;
  /** What the count is of, for a screen reader. */
  noun: string;
  rows: NeedsRow[];
  /** The first cases by their next hearing, soonest first: the card's preview. */
  preview: NeedsRow[];
  /** The line under the title: what each row's days count. The list's parts are tabs on
      its own page, not counts on the card (owner, 2026-12-16). */
  fact: string;
  /** What each row's days count, for a screen reader. */
  daysLabel: string;
  /** The list's own page: "View all". None where the list has no page yet. */
  href?: string;
  /** Its cases lead nowhere from the card: the undated list on a seat that gives no dates
      (the CMO, note 1.2, 3c: "no need for link"; the bench clerk, owner 2026-12-17). */
  inert?: boolean;
};

/** Hearings this close are ones the CMO can still save by chasing the process (board 8). */
export const HEARING_SOON_DAYS = 7;

/** Days from the court's today to the case's next hearing; `null` when it has none. */
export function daysToHearing(row: ListRow, docket: CourtDocket): number | null {
  return row.case.nextHearing === null ? null : Math.round((row.case.nextHearing - docket.today) / DAY_MS);
}

const PREVIEW = 3;
/** Soonest hearing first; undated cases last; a tie goes to the longer wait. */
function byNextHearing(rows: NeedsRow[]): NeedsRow[] {
  const at = (r: NeedsRow) => r.case.nextHearing ?? Number.POSITIVE_INFINITY;
  return [...rows].sort((a, b) => at(a) - at(b) || b.days - a.days);
}

/**
 * The magistrate's lists, in note 1.2 §2 order: the judgments waiting on them, dates set far
 * off, cases gone silent, and cases with no next hearing date. Each card previews its cases
 * by next hearing, soonest first (the undated ones, having none, longest waiting first), and
 * opens its list's own page. An empty list is left out until its first case. The CMO's
 * process to chase left this page on 2026-12-17 (owner): the CMO signs in as the scrutiny
 * officer and has it on their own dashboard (`cmoCards`).
 *
 * No next hearing date joined on 2026-12-17 (owner, from the board-vs-built canvas page):
 * the magistrate gives the dates, so here its rows open scheduling (§2d, "link to schedule
 * hearings"), as its list page's rows already do; on the CMO's and the bench clerk's seats
 * the same rows open nothing.
 */
export function needsCards(docket: CourtDocket): NeedsCard[] {
  const fromList = (id: "ready" | "far" | "silent", noun: string, fact: string): NeedsCard => {
    const list = dashList(id, docket);
    const rows = (list.rows ?? []).map((r) => ({ ...r, opens: OPENS[id] }));
    return {
      id,
      label: list.title,
      noun,
      rows,
      preview: byNextHearing(rows).slice(0, PREVIEW),
      fact,
      daysLabel: list.daysLabel,
      href: list.href!,
    };
  };

  return [
    fromList("ready", "awaiting judgment", "Days since reserved"),
    fromList("far", "dated far off", "Days past the usual gap"),
    fromList("silent", "gone silent", "Days silent"),
    seatCard(docket, "undated", "with no next hearing date", "Days since the last hearing", OPENS.undated, false),
  ].filter((card) => card.rows.length > 0);
}

/**
 * The CMO / FSO's lists, on the scrutiny officer's seat (owner, 2026-12-17: the CMO / FSO
 * signs in as the scrutiny officer, so their dashboard shows only their own work). Note
 * 1.2 §3 in its order: silent cases, payment not made, paid but cover not submitted,
 * summons with no update, no next hearing date, cover not back before the hearing. Each
 * card previews by next hearing as the magistrate's do, and an empty list is left out
 * until its first case. Undated cases open nothing (3c). Silent cases and both cover lists
 * read demo data on the demo court (`demoSilentCases`, `coverNotSubmitted`, `coverNotBack`).
 */
export function cmoCards(docket: CourtDocket): NeedsCard[] {
  const card = (id: NeedsCard["id"], noun: string, fact: string, opens: string, inert = false) =>
    seatCard(docket, id, noun, fact, opens, inert);
  return [
    card("silent", "gone silent", "Days silent", OPENS.silent),
    card("unpaid", "with payment not made", "Days since issued", OPENS.unpaid),
    card("coverNotSubmitted", "with the cover not submitted", "Days since paid", OPENS.summons),
    card("summons", "summons with no update", "Days since sent", OPENS.summons),
    card("undated", "with no next hearing date", "Days since the last hearing", "", true),
    card("coverNotBack", "with the cover not back", "Days since sent", OPENS.summons),
  ].filter((c) => c.rows.length > 0);
}

/**
 * One of a daily seat's lists as a card: titled as the list's own page, so the card and the
 * page agree, and previewed by next hearing, or longest waiting where there is no date.
 */
function seatCard(docket: CourtDocket, id: NeedsCard["id"], noun: string, fact: string, opens: string, inert: boolean): NeedsCard {
  const list = dashList(id, docket);
  const rows = (list.rows ?? []).map((r) => ({ ...r, opens }));
  return {
    id,
    label: FOR_YOU_LISTS.find((l) => l.id === id)?.title ?? list.title,
    noun,
    rows,
    preview: byNextHearing(rows).slice(0, PREVIEW),
    fact,
    daysLabel: fact,
    href: list.href,
    inert,
  };
}

/**
 * The bench clerk's lists (owner, 2026-12-17, from canvas round 1): note 1.2 §4, sections
 * D, C and B, most urgent first. Process with a hearing coming up, then payment, then
 * delivery; the undated register; cases past a stage's limit (one list, split by stage on
 * its page); and dates set far off. No silent cases: §4 does not list them. The clerk gives
 * no dates, so undated cases open nothing, as for the CMO. Section A, the register check,
 * is a table beside these, not a list.
 */
export function benchClerkCards(docket: CourtDocket): NeedsCard[] {
  const card = (id: NeedsCard["id"], noun: string, fact: string, opens: string, inert = false) =>
    seatCard(docket, id, noun, fact, opens, inert);
  return [
    card("hearingSoon", "with process pending and a hearing coming up", "Days to the hearing", OPENS.summons),
    card("unpaid", "with payment not made", "Days since issued", OPENS.unpaid),
    card("undelivered", "with process not delivered", "Days since paid", OPENS.summons),
    card("undated", "with no next hearing date", "Days since the last hearing", "", true),
    card("overdue", "past a stage's limit", "Days in the stage", OPENS.overdue),
    card("far", "dated far off", "Days past the usual gap", OPENS.far),
  ].filter((c) => c.rows.length > 0);
}
