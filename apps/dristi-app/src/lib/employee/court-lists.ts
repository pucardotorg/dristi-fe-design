import { STAGES, type CourtDocket, type DocketCase } from "./court-docket";
import { endings, ENDINGS, GROUP_LABEL } from "./magistrate-dashboard";
import { formatCount } from "./register-rows";
import { courtSummary } from "./role-dashboard";

/**
 * The court tab's case lists: each count on the dashboard's The court tab opens one as a
 * page of its own (owner, 2026-12-17). The list sits in the address, so the top bar's trail
 * can name it and the way back lands on the court tab.
 *
 * A list's slug says what it is: `age-young`, `age-middle` and `age-old` for the age bands,
 * `old-<stage>` for one stage's cases over 6 months, and `ended-<ending>` for one way of
 * ending over the last 12 complete months.
 */
export type CourtList = {
  slug: string;
  title: string;
  /** "75 cases · oldest first" */
  summary: string;
  rows: { case: DocketCase; days: number }[];
  daysHeader: string;
};

/** The dashboard's view the lists are opened from, and the one the way back lands on. */
export const COURT_LISTS_VIEW = "court";

export const courtListHref = (slug: string) => `/employee/court-lists/${slug}`;

const AGE_NAMES = { young: "up to 3 months", middle: "3–6 months", old: "over 6 months" } as const;
type AgeKey = keyof typeof AGE_NAMES;

/** The ways of ending a count can open: each group, each ending, and the move to long pending. */
const ENDED_LABELS: Record<string, string> = {
  ...GROUP_LABEL,
  ...Object.fromEntries(ENDINGS.map((e) => [e.key, e.label])),
  longPending: "Moved to the long pending register",
};

type Parsed = { kind: "age"; key: AgeKey } | { kind: "old"; key: string; label: string } | { kind: "ended"; key: string; label: string };

function parse(slug: string): Parsed | null {
  const at = slug.indexOf("-");
  if (at < 0) return null;
  const kind = slug.slice(0, at);
  const key = slug.slice(at + 1);
  if (kind === "age" && key in AGE_NAMES) return { kind, key: key as AgeKey };
  if (kind === "old") {
    /* The ages count registered cases, so a case still at registration is never over 6 months. */
    const stage = STAGES.find((s) => s.key === key && s.key !== "registration");
    return stage ? { kind, key, label: stage.label } : null;
  }
  if (kind === "ended" && Object.hasOwn(ENDED_LABELS, key)) return { kind, key, label: ENDED_LABELS[key] };
  return null;
}

/** A list's title, known from its slug alone: the top bar's trail names the page with it. */
export function courtListTitle(slug: string): string | undefined {
  const p = parse(slug);
  if (!p) return undefined;
  if (p.kind === "age") return `Pending ${AGE_NAMES[p.key]}`;
  if (p.kind === "old") return `${p.label}, pending over 6 months`;
  return `${p.label} · 12 months`;
}

const counted = (n: number, order: string) => `${formatCount(n)} ${n === 1 ? "case" : "cases"} · ${order}`;

export function courtList(docket: CourtDocket, slug: string): CourtList | null {
  const p = parse(slug);
  const title = courtListTitle(slug);
  if (!p || !title) return null;
  if (p.kind === "ended") {
    const line = endings(docket).lines.find((l) => l.key === p.key);
    const rows = line?.cases ?? [];
    return { slug, title, summary: counted(rows.length, "longest first"), rows, daysHeader: "Days from filing to closing" };
  }
  const ages = courtSummary(docket).ages;
  const rows = p.kind === "age" ? ages[p.key] : ages.old.filter((a) => a.case.stage === p.key);
  return { slug, title, summary: counted(rows.length, "oldest first"), rows, daysHeader: "Days since filing" };
}
