"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRightIcon,
  ChevronDownIcon,
  InboxIcon,
  Layers2Icon,
  PenToolIcon,
  SearchIcon,
  Trash2Icon,
  WalletIcon,
} from "lucide-react";

import {
  applyQueueFilters,
  courtsOf,
  defaultSortFor,
  isQueueTab,
  pageWindow,
  QUEUE_TABS,
  sortOptionFor,
  TAB_LAYOUT,
  TAB_SORTS,
  type ColumnId,
  type QueueRow,
  type QueueTab,
} from "@/lib/filing/queue";
import { money } from "@/lib/filing/format";
import { NEW_FILING } from "@/lib/filing/steps";
import { cn } from "@/lib/utils";
import { translateText } from "@/i18n/translate-text";
import { withOrigin } from "@/lib/nav/origin";
import { useMediaQuery } from "@/hooks/use-media-query";
import { RegisterTrayCard, useOneOpen } from "@/components/cases/register-card";
import {
  REGISTER_CARDS_ONLY,
  REGISTER_CARDS_QUERY,
  REGISTER_TABLE_ONLY,
  SHOW_MORE_STEP,
} from "@/components/cases/register-layout";
import { FilterPills } from "@/components/bulk/filter-pills";
import { Identifier } from "@/components/chrome/identifier";
import { OverflowTabsList } from "@/components/chrome/overflow-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { rowActivation, rowOpener } from "@/lib/employee/row-activation";
import { Tabs, TabsContent } from "@/components/ui/tabs";

/** The tone words, so a colour is never the only thing saying "this one is late". */
const TONE_CLASS: Record<QueueRow["info"]["tone"], string> = {
  default: "text-muted-foreground",
  warning: "text-warning-ink",
  danger: "text-destructive-ink",
};

/** Matches the cases list, so the app's two tables of cases page the same way. */
const PAGE_SIZES = [10, 15, 20, 25, 30] as const;
const DEFAULT_PAGE_SIZE = 10;

export type QueueData = Record<QueueTab, QueueRow[]>;

/* The desk layout, stated twice because Tailwind has no "or": a mouse from `md`, or any
   landscape screen from `md`. Everything else (phones, upright tablets) is the base. */
const DESK_GUTTER = "md:pointer-fine:px-6 md:landscape:px-6";
const DESK_HEAD = "md:pointer-fine:px-6 md:pointer-fine:pt-6 md:landscape:px-6 md:landscape:pt-6";
const DESK_PAGER = "hidden md:pointer-fine:flex md:landscape:flex";

/** The view, as it lives in the URL — so back, refresh and a shared link all restore it. */
type View = {
  tab: QueueTab;
  /** Single filings, bulk batches, or both (Tej, 2026-11-16). */
  kind: Kind;
  q: string;
  court: string;
  sort: string;
  page: number;
  size: number;
};

type Kind = "all" | "single" | "bulk";

function readView(params: URLSearchParams): View {
  const tabParam = params.get("tab");
  const kindParam = params.get("kind");
  const tab: QueueTab = isQueueTab(tabParam) ? tabParam : "drafts";
  const size = Number(params.get("size"));
  return {
    tab,
    kind: kindParam === "single" || kindParam === "bulk" ? kindParam : "all",
    q: params.get("q") ?? "",
    court: params.get("court") ?? "",
    sort: sortOptionFor(tab, params.get("sort")).value,
    page: Math.max(1, Number(params.get("page")) || 1),
    size: (PAGE_SIZES as readonly number[]).includes(size) ? size : DEFAULT_PAGE_SIZE,
  };
}

/** Only what differs from the default is written, so a plain `/filings` stays plain. */
function writeView(view: View): string {
  const params = new URLSearchParams();
  if (view.tab !== "drafts") params.set("tab", view.tab);
  if (view.kind !== "all") params.set("kind", view.kind);
  if (view.q) params.set("q", view.q);
  if (view.court) params.set("court", view.court);
  if (view.sort !== defaultSortFor(view.tab)) params.set("sort", view.sort);
  if (view.page > 1) params.set("page", String(view.page));
  if (view.size !== DEFAULT_PAGE_SIZE) params.set("size", String(view.size));
  const query = params.toString();
  return query ? `?${query}` : "";
}

/**
 * Everything filed, in four states, over one row model.
 *
 * The tab carries the status, so no row repeats it as a badge — the cure for the constant
 * Status column the old dashboard had. Each row gets one action, which links into the
 * screen that owns that work rather than restating it here.
 *
 * View state lives in the URL, the way `/cases` already does it: open a case from a row,
 * come back, and the tab, search, filter and page are still there.
 */
/** The one bulk act each selectable tab offers — never more than one at a time. */
const BULK_KIND: Partial<Record<QueueTab, "discard" | "sign" | "pay">> = {
  drafts: "discard",
  pendingSignature: "sign",
  pendingPayment: "pay",
};

/**
 * Whether one row can join this tab's bulk act. Every drafts row can be discarded and
 * every pending-payment row with a fee still owed can be paid (one already paid, waiting
 * to reach the court, carries no amount), but a pending-signature row is only yours to
 * bulk-sign when you are one of the people still asked — ticking it would otherwise
 * promise a signature the batch cannot actually collect.
 */
function rowBulkable(tab: QueueTab, row: QueueRow): boolean {
  // A batch is acted on in its own steps, never ticked here with single filings.
  if (row.batch) return false;
  if (tab === "pendingSignature") return !!row.youPending;
  if (tab === "pendingPayment") return row.amount !== undefined && row.payable !== false;
  return true;
}

export function FilingsQueue({
  data: everything,
  ready,
  onDiscard,
  onBulk,
}: {
  data: QueueData;
  ready: boolean;
  /** Throwing drafts away is the one destructive act here; the screen owns the
      confirmation, the row (or the selection) only asks for it. */
  onDiscard: (ids: string[]) => void;
  /** Bulk sign or bulk pay — the screen owns the one-OTP / one-transaction dialog,
      the row (or the selection) only names what it acts on. */
  onBulk: (kind: "sign" | "pay", rows: QueueRow[]) => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const view = readView(new URLSearchParams(searchParams.toString()));
  // Single filings, bulk batches, or both: the pills split the open tab; tabs count all.
  const hasBulk = Object.values(everything).some((rows) => rows.some((r) => r.batch));
  // The switch shows only where this tab holds both kinds; elsewhere a kind picked on
  // another tab must not quietly empty the list.
  const tabRows = everything[view.tab];
  const bothKinds = tabRows.some((r) => r.batch) && tabRows.some((r) => !r.batch);
  const data = React.useMemo<QueueData>(() => {
    if (view.kind === "all" || !bothKinds) return everything;
    const keep = (r: QueueRow) => (view.kind === "bulk" ? !!r.batch : !r.batch);
    return Object.fromEntries(
      Object.entries(everything).map(([t, rows]) => [t, rows.filter(keep)]),
    ) as QueueData;
  }, [everything, view.kind, bothKinds]);

  /* Drafts, pending-signature and pending-payment rows can be ticked and acted on
     together; the other tabs have no bulk act to offer. The selection is this screen's,
     not the URL's, and it empties when the tab changes — a row ticked on Drafts means
     nothing on Registered. */
  const bulkKind = BULK_KIND[view.tab];
  const selectable = !!bulkKind;
  const [selected, setSelected] = React.useState<ReadonlySet<string>>(() => new Set());
  const [selectedTab, setSelectedTab] = React.useState(view.tab);
  /* Under a finger the list is cards that grow by "Show more" and has no pages (owner,
     Sept 21); the table keeps its pager. One tray open at a time. */
  const cards = useMediaQuery(REGISTER_CARDS_QUERY);
  /* The dock (owner, 2026-11-17): once the list reaches the top bar, the tabs, the
     controls and the column headings pin together and widen to the page's edges, so
     the list becomes the page's section. A sentinel says when; the band's height tells
     the headings where to rest under it. */
  const sentinel = React.useRef<HTMLDivElement>(null);
  const band = React.useRef<HTMLDivElement>(null);
  const [docked, setDocked] = React.useState(false);
  /* Switching tabs while scrolled into the list: a shorter tab would shorten the page, the browser would
     pull the scroll up, and the whole list would jump. The list keeps the height it had
     until the page can let go of it without moving (the reader has scrolled up enough
     that the extra is all below the window). */
  const tabsRef = React.useRef<HTMLDivElement>(null);
  const [heldHeight, setHeldHeight] = React.useState<number | null>(null);
  const switchTab = (tab: QueueTab) => {
    if (tabsRef.current) setHeldHeight(tabsRef.current.offsetHeight);
    go({ tab, sort: defaultSortFor(tab), page: 1 });
  };
  React.useEffect(() => {
    if (heldHeight === null) return;
    const release = () => {
      const el = tabsRef.current;
      if (!el) return setHeldHeight(null);
      const kids = [...el.children] as HTMLElement[];
      const natural = kids.length
        ? kids[kids.length - 1].getBoundingClientRect().bottom - kids[0].getBoundingClientRect().top
        : 0;
      const extra = heldHeight - natural;
      if (
        extra <= 0 ||
        window.scrollY + window.innerHeight <= document.documentElement.scrollHeight - extra
      ) {
        setHeldHeight(null);
      }
    };
    window.addEventListener("scroll", release, { passive: true });
    return () => window.removeEventListener("scroll", release);
  }, [heldHeight]);
  const [bandHeight, setBandHeight] = React.useState(0);
  React.useEffect(() => {
    const mark = sentinel.current;
    if (!mark) return;
    const io = new IntersectionObserver(
      ([entry]) => setDocked(!entry.isIntersecting && entry.boundingClientRect.top < 64),
      { rootMargin: "-56px 0px 0px 0px" },
    );
    io.observe(mark);
    return () => io.disconnect();
  }, []);
  /* Where even wrapped names can't make the table fit (a narrow desk with the rail
     open), it scrolls sideways as before and the headings stop pinning: a clipped
     column is worse than headings that scroll away. */
  const tableBox = React.useRef<HTMLDivElement>(null);
  const [tight, setTight] = React.useState(false);
  React.useEffect(() => {
    const box = tableBox.current;
    if (!box) return;
    const check = () => {
      const table = box.querySelector("table");
      setTight(!!table && table.scrollWidth > box.clientWidth + 1);
    };
    const ro = new ResizeObserver(check);
    ro.observe(box);
    const table = box.querySelector("table");
    if (table) ro.observe(table);
    return () => ro.disconnect();
  });
  React.useEffect(() => {
    const el = band.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBandHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [visible, setVisible] = React.useState(SHOW_MORE_STEP);
  const tray = useOneOpen<string>();
  if (selectedTab !== view.tab) {
    setSelectedTab(view.tab);
    setSelected(new Set());
    setVisible(SHOW_MORE_STEP);
  }
  const toggleSelected = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const setManySelected = (ids: string[], on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  const go = React.useCallback(
    (next: Partial<View>) => {
      router.replace(`${pathname}${writeView({ ...view, ...next })}`, { scroll: false });
    },
    [router, pathname, view],
  );

  /*
   * Every row action leaves this screen, and three of the four leave the area entirely —
   * the scrutiny correction round lives under `/tasks`. The view is recorded on the link
   * so the breadcrumb over there can bring the person back to this tab, this search, this
   * page, rather than to whichever root that screen's route happens to sit under.
   */
  const here = `${pathname}${writeView(view)}`;

  const rows = data[view.tab];
  const returnedCount = ready ? data.returned.length : 0;
  const layout = TAB_LAYOUT[view.tab];
  const courts = React.useMemo(() => courtsOf(rows), [rows]);
  const sort = sortOptionFor(view.tab, view.sort);

  // A court chosen on one tab may not exist on the next. Rather than silently filtering
  // everything out, the filter drops itself — the search carries over, because a party
  // name means the same thing on every tab.
  const court = courts.includes(view.court) ? view.court : "";

  const filtered = React.useMemo(
    () => applyQueueFilters(rows, { q: view.q, court, sort }),
    [rows, view.q, court, sort],
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / view.size));
  const page = Math.min(view.page, pageCount);
  const start = (page - 1) * view.size;
  const slice = cards ? filtered.slice(0, visible) : filtered.slice(start, start + view.size);

  /* Rows that were ticked and then filtered or paged away still count — the bulk
     button names how many, and (for a discard) the confirmation names them again. */
  const selectedRows = rows.filter((row) => selected.has(row.id));
  const selectedIds = selectedRows.map((row) => row.id);
  // Only a bulkable row can be part of "select all" — ticking a pending-signature row
  // that is waiting entirely on other parties would let the page promise a signature
  // the batch has no way to collect.
  const pageIds = slice.filter((row) => rowBulkable(view.tab, row)).map((row) => row.id);
  const selectedOnPage = pageIds.filter((id) => selected.has(id)).length;
  const pageState: boolean | "indeterminate" =
    selectedOnPage === 0 ? false : selectedOnPage === pageIds.length ? true : "indeterminate";

  /* Single filings, bulk batches, or both, as the product's filter pills (owner,
     2026-11-17: the segmented switch read as a different kind of control from every
     other list). Each pill counts what pressing it yields on this tab, so the pill and
     the tab above it never disagree. */
  const kindCounts = {
    all: everything[view.tab].length,
    single: everything[view.tab].filter((r) => !r.batch).length,
    bulk: everything[view.tab].filter((r) => r.batch).length,
  };
  // Only when this tab holds both kinds: "All 2 · Single 2" says the same thing twice.
  // The search and selects sit right-aligned, so nothing moves when the pills go.
  const pills =
    hasBulk && bothKinds ? (
      <FilterPills
        value={view.kind}
        onChange={(v) => go({ kind: v as Kind, page: 1 })}
        total={ready ? kindCounts.all : 0}
        filters={[
          { id: "single", label: "Single", count: ready ? kindCounts.single : 0 },
          { id: "bulk", label: "Bulk", count: ready ? kindCounts.bulk : 0 },
        ]}
        label="Show single filings, bulk batches, or both"
      />
    ) : null;

  const search = (
    <InputGroup className={cards ? undefined : "w-72 flex-none"}>
      <InputGroupAddon>
        <SearchIcon aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        autoComplete="off"
        value={view.q}
        onChange={(event) => go({ q: event.target.value, page: 1 })}
        placeholder={
          hasBulk ? "Search by party, number or batch" : "Search by party name or number"
        }
        aria-label="Filter this list by party name or number"
      />
    </InputGroup>
  );

  const courtFilter =
    courts.length > 1 ? (
      <NativeSelect
        value={court}
        onChange={(event) => go({ court: event.target.value, page: 1 })}
        aria-label="Filter by court"
        className={cards ? "w-full" : "max-w-60"}
      >
        <NativeSelectOption value="">All courts</NativeSelectOption>
        {courts.map((name) => (
          <NativeSelectOption key={name} value={name}>
            {name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    ) : null;

  const order = (
    <NativeSelect
      value={sort.value}
      onChange={(event) => go({ sort: event.target.value, page: 1 })}
      aria-label="Order this list"
      className={cards ? cn("w-full", !courtFilter && "col-span-2") : undefined}
    >
      {TAB_SORTS[view.tab].map((option) => (
        <NativeSelectOption key={option.value} value={option.value}>
          {translateText(t, option.label)}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );

  /* The selection's one act, at the row's far end, over the table's action column.
     Under a finger it rides the bottom bar instead. */
  const selectionAct =
    bulkKind === "discard" && selectedIds.length > 0 ? (
      <Button
        variant="destructive"
        onClick={() => onDiscard(selectedIds)}
        className="shrink-0 tabular-nums"
      >
        <Trash2Icon data-icon="inline-start" aria-hidden />
        Discard {selectedIds.length} {selectedIds.length === 1 ? "draft" : "drafts"}
      </Button>
    ) : bulkKind === "sign" && selectedRows.length > 0 ? (
      <Button onClick={() => onBulk("sign", selectedRows)} className="shrink-0 tabular-nums">
        <PenToolIcon data-icon="inline-start" aria-hidden />
        Sign {selectedRows.length} {selectedRows.length === 1 ? "document" : "documents"}
      </Button>
    ) : bulkKind === "pay" && selectedRows.length > 0 ? (
      <Button onClick={() => onBulk("pay", selectedRows)} className="shrink-0 tabular-nums">
        <WalletIcon data-icon="inline-start" aria-hidden />
        Pay {money(selectedRows.reduce((sum, row) => sum + (row.amount ?? 0), 0))}
      </Button>
    ) : null;

  /* One line, as on Pending tasks and Bulk filing: the pills on the left say which
     filings, the search and the selects on the right narrow and order them. The pills
     never shrink below their own width, so on a narrow desk the controls drop to a
     second line (the band is measured) rather than clipping a pill. On a desk the row rides the docking band with the tabs; under
     a finger it scrolls with the cards, stacked: pills, search, then the two selects. */
  const toolbar = cards ? (
    <div className="grid grid-cols-2 items-center gap-3 px-4 py-4">
      {pills ? <div className="col-span-2 flex min-w-0">{pills}</div> : null}
      <div className="col-span-2">{search}</div>
      {courtFilter}
      {order}
    </div>
  ) : (
    <div className="flex flex-wrap items-center gap-3 px-6 pt-4 pb-2">
      {pills ? <div className="flex min-w-fit flex-1">{pills}</div> : null}
      <div className="ml-auto flex min-w-0 items-center gap-3">
        {search}
        {courtFilter}
        {order}
        {selectionAct}
      </div>
    </div>
  );

  const body = (
    <>
      {cards ? toolbar : null}
      {!ready ? (
        <div className={cn("flex flex-col gap-3 px-4 pb-8", DESK_GUTTER)} aria-hidden>
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : slice.length === 0 ? (
        <Empty className="border-0 px-6 pb-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              {rows.length === 0 ? <InboxIcon aria-hidden /> : <SearchIcon aria-hidden />}
            </EmptyMedia>
            <EmptyTitle className="text-body font-semibold">
              {rows.length === 0 ? emptyTitle(view.tab) : "No filings match your search"}
            </EmptyTitle>
            <EmptyDescription className="text-body-compact">
              {rows.length === 0
                ? emptyHint(view.tab)
                : "Try a different name or number, or clear the filters."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            {rows.length === 0 ? (
              view.tab === "drafts" ? (
                <Button asChild>
                  <Link href={NEW_FILING}>
                    Start a cheque-bounce filing
                    <ArrowRightIcon data-icon="inline-end" aria-hidden />
                  </Link>
                </Button>
              ) : null
            ) : (
              <Button variant="outline" onClick={() => go({ q: "", court: "", page: 1 })}>
                Clear filters
              </Button>
            )}
          </EmptyContent>
        </Empty>
      ) : (
        <>
          <ul className={cn("flex flex-col gap-3 px-4 pb-4", REGISTER_CARDS_ONLY)}>
            {slice.map((row) => (
              <li key={row.id}>
                <RegisterTrayCard
                  title={row.batch ? `${row.parties} · ${row.batch.number}` : row.parties}
                  open={tray.isOpen(row.id)}
                  onOpenChange={tray.toggle(row.id)}
                  marked={selected.has(row.id)}
                  // OPEN DECISION (see PR #31): selected is a light teal wash here, while
                  // Cases and Pending tasks keep the DS beige `accent-strong`. The product
                  // needs one; settle it before copying either to another screen.
                  className={cn(
                    "relative",
                    selected.has(row.id) && "border-primary/40 bg-brand-muted/50",
                  )}
                  leading={
                    selectable && rowBulkable(view.tab, row) ? (
                      <Checkbox
                        checked={selected.has(row.id)}
                        onCheckedChange={() => toggleSelected(row.id)}
                        aria-label={`Select ${row.parties}`}
                        className="size-5"
                      />
                    ) : undefined
                  }
                  actions={
                    <>
                      {row.action ? (
                        <Button asChild>
                          <Link href={withOrigin(row.action.href, here)}>
                            {row.action.label}
                            <ArrowRightIcon data-icon="inline-end" aria-hidden />
                          </Link>
                        </Button>
                      ) : null}
                      {row.discardable ? (
                        <Button variant="outline" onClick={() => onDiscard([row.id])}>
                          <Trash2Icon data-icon="inline-start" aria-hidden />
                          Discard
                        </Button>
                      ) : null}
                    </>
                  }
                >
                  {/* The Pending tasks card's grammar: under the title, the one line
                      that says how urgent this is; under a hairline, what identifies
                      it (or, for a draft, how far along it is). */}
                  {row.batch ? (
                    <p
                      className={cn(
                        "-mt-2 text-body-compact text-muted-foreground tabular-nums",
                        selectable && "pl-8",
                      )}
                    >
                      {row.batch.cases}
                    </p>
                  ) : null}
                  <p
                    className={cn(
                      "-mt-2 text-body-compact text-muted-foreground",
                      selectable && "pl-8",
                    )}
                  >
                    {layout.info}{" "}
                    {row.count !== undefined ? (
                      <Badge variant="secondary" className="tabular-nums">
                        {row.count}
                      </Badge>
                    ) : (
                      <span
                        className={cn(
                          "font-medium tabular-nums",
                          row.info.lead === "NA"
                            ? "font-normal text-muted-foreground"
                            : row.info.tone === "default"
                              ? "text-foreground"
                              : TONE_CLASS[row.info.tone],
                        )}
                      >
                        {row.info.lead}
                      </span>
                    )}
                    {row.info.sub ? (
                      <span className={TONE_CLASS[row.info.tone]}>
                        <span aria-hidden> · </span>
                        {row.info.sub}
                      </span>
                    ) : null}
                  </p>
                  <div className="flex items-center justify-between gap-3 border-t border-hairline pt-3">
                    {row.progress ? (
                      <>
                        <span className="text-body-compact">{row.caseType}</span>
                        <span className="text-caption text-muted-foreground tabular-nums">
                          Last saved {row.progress.savedOn}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="text-body-compact">{row.caseType}</span>
                        <span className="text-caption text-muted-foreground">
                          {row.ref ? <Identifier value={row.ref} copyable={false} /> : null}
                          {row.ref && row.court ? <span aria-hidden> · </span> : null}
                          {row.court || (row.ref ? null : "Court not assigned")}
                        </span>
                      </>
                    )}
                  </div>
                  {/* While picking, the whole card is the toggle, as on Cases. Pointer
                      only: the checkbox is the same control for a keyboard. */}
                  {selectable && rowBulkable(view.tab, row) && selected.size > 0 ? (
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-hidden
                      onClick={() => toggleSelected(row.id)}
                      className="absolute inset-0 z-20 cursor-pointer rounded-xl"
                    />
                  ) : null}
                </RegisterTrayCard>
              </li>
            ))}
          </ul>

          {cards && filtered.length > slice.length ? (
            <div className="px-4 pb-4">
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => setVisible((count) => count + SHOW_MORE_STEP)}
              >
                Show more
                <ChevronDownIcon data-icon="inline-end" aria-hidden />
              </Button>
            </div>
          ) : null}

          {/* Touch: ticking a draft raises one bar from the bottom edge, where the thumb
              is, in the selection bar's own grammar (count and Clear left, the act
              right). Zero height, so it never moves the list; it rides the bottom of the
              screen while the list is on it. Same travel and curve as the bottom sheets.
              Reduced motion keeps the fade and drops the travel. */}
          {cards && selectable ? (
            <div className="pointer-events-none sticky bottom-0 z-30 h-0">
              <div
                role="region"
                aria-label="Selected filings"
                inert={selectedIds.length === 0 || undefined}
                className={cn(
                  "border-hairline shadow-modal pointer-events-auto absolute inset-x-4 bottom-[calc(--spacing(4)+env(safe-area-inset-bottom))] flex items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 transition-[translate,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-opacity",
                  selectedIds.length === 0 &&
                    "translate-y-[calc(100%+--spacing(8))] opacity-0 duration-200 motion-reduce:translate-y-0",
                )}
              >
                <p
                  className="flex flex-wrap items-center gap-x-3 text-body-compact text-muted-foreground"
                  aria-live="polite"
                >
                  <span className="tabular-nums">{selectedIds.length} selected</span>
                  <Button
                    variant="link"
                    className="h-auto p-0 font-normal underline"
                    onClick={() => setSelected(new Set())}
                  >
                    Clear
                  </Button>
                </p>
                {bulkKind === "discard" ? (
                  <Button variant="destructive" onClick={() => onDiscard(selectedIds)}>
                    <Trash2Icon data-icon="inline-start" aria-hidden />
                    Discard
                  </Button>
                ) : (
                  <Button
                    onClick={() => onBulk(bulkKind === "sign" ? "sign" : "pay", selectedRows)}
                  >
                    {bulkKind === "sign" ? (
                      <PenToolIcon data-icon="inline-start" aria-hidden />
                    ) : (
                      <WalletIcon data-icon="inline-start" aria-hidden />
                    )}
                    {bulkKind === "sign" ? "Sign" : "Pay"}
                  </Button>
                )}
              </div>
            </div>
          ) : null}

          {/* Clip, not scroll: a scrolling box would hold the headings in place of the page.
              The table container gets the same, for the same reason. */}
          <div
            ref={tableBox}
            className={cn(
              tight
                ? "overflow-x-auto"
                : "overflow-x-clip [&>[data-slot=table-container]]:overflow-visible",
              // Inset like every other register: the heading well and the row fills sit
              // 8px inside the card's edge instead of running into its border.
              "px-2",
              REGISTER_TABLE_ONLY,
            )}
          >
            <Table aria-label={layout.label}>
              <TableHeader
                className={tight ? undefined : "sticky z-[21]"}
                style={tight ? undefined : { top: `calc(3.5rem + ${bandHeight}px + 0.5rem)` }}
              >
                <TableRow className="border-hairline">
                  {selectable ? (
                    <TableHead className="w-10 pl-4">
                      {/* A page of batches alone has nothing to tick: the column stays, empty. */}
                      {pageIds.length ? (
                        <Checkbox
                          checked={pageState}
                          onCheckedChange={(checked) => setManySelected(pageIds, checked === true)}
                          aria-label={
                            pageState === true
                              ? "Clear the selection on this page"
                              : "Select every row on this page that can be acted on"
                          }
                        />
                      ) : null}
                    </TableHead>
                  ) : null}
                  {layout.columns.map((column) => (
                    <TableHead
                      key={column}
                      className={cn(
                        column === layout.columns[0] && !selectable && "pl-4",
                        column === "action" && "pr-4 text-right",
                      )}
                    >
                      {headingFor(column, layout)}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {slice.map((row) => (
                  <TableRow
                    key={row.id}
                    /* The whole row opens the filing (owner, 2026-10-13: "don't force me
                       to click Fix defects"). Delegated in script by the product's row
                       pattern — a link stretched over a `relative` <tr> does not reach
                       across the row in every browser. Checkboxes and buttons keep their
                       own clicks. */
                    // OPEN DECISION (see PR #31): the cards' light teal wash, not the DS
                    // beige `accent-strong` that Cases and Pending tasks still use.
                    {...(row.action
                      ? rowActivation(
                          "border-hairline data-[state=selected]:bg-brand-muted/50 data-[state=selected]:hover:bg-brand-muted/75",
                        )
                      : {
                          className: "border-hairline data-[state=selected]:bg-brand-muted/50",
                        })}
                    data-state={selected.has(row.id) ? "selected" : undefined}
                  >
                    {selectable ? (
                      <TableCell className="w-10 pl-4">
                        {/* Waiting entirely on other parties, on Pending signature, is
                            not something a bulk sign can act on — the cell stays, so the
                            column still lines up, but there is nothing to tick. */}
                        {row.batch ? (
                          // A batch is never ticked here: its bulk mark takes the box's place,
                          // so its name starts on the same line as a single filing's.
                          <span className="-ml-1 flex">
                            <BatchMark />
                          </span>
                        ) : rowBulkable(view.tab, row) ? (
                          // z-10 lifts the box above the row's stretched action link, so
                          // a click ticks the row instead of opening it.
                          <div className="relative z-10 flex items-center">
                            <Checkbox
                              checked={selected.has(row.id)}
                              onCheckedChange={() => toggleSelected(row.id)}
                              aria-label={`Select ${row.parties}`}
                            />
                          </div>
                        ) : null}
                      </TableCell>
                    ) : null}
                    {layout.columns.map((column) => (
                      <TableCell
                        key={column}
                        className={cn(
                          column === layout.columns[0] && !selectable && "pl-4",
                          column === "action" && "pr-4",
                          column === "parties" && "font-medium",
                          column === "court" && "text-muted-foreground",
                          // Names may take two lines on a narrow desk, so the table fits
                          // rather than clipping: the pinned headings rule out a sideways scroll.
                          (column === "parties" || column === "court") && "whitespace-normal",
                        )}
                      >
                        {renderCell(
                          column,
                          row,
                          onDiscard,
                          here,
                          selectable,
                          slice.some((r) => r.discardable),
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <p className={cn("px-4 pb-4 text-caption text-muted-foreground", REGISTER_CARDS_ONLY)}>
            Showing <span className="tabular-nums">{slice.length}</span> of{" "}
            <span className="tabular-nums">{filtered.length}</span>
          </p>

          <div
            className={cn(
              "flex-wrap items-center justify-between gap-4 border-t border-hairline px-6 py-4",
              DESK_PAGER,
            )}
          >
            {/* `items-center` on one line, and the select at the DS `sm` height with
                caption type, so the count and the size read as one sentence. */}
            <div className="flex items-center gap-3">
              <p className="text-caption leading-none text-muted-foreground">
                Showing <span className="tabular-nums">{start + 1}</span>–
                <span className="tabular-nums">{Math.min(start + view.size, filtered.length)}</span>{" "}
                of <span className="tabular-nums">{filtered.length}</span>
              </p>
              <NativeSelect
                value={String(view.size)}
                onChange={(event) => go({ size: Number(event.target.value), page: 1 })}
                aria-label="Rows per page"
                size="sm"
                className="w-auto [&_select]:text-caption"
              >
                {PAGE_SIZES.map((size) => (
                  <NativeSelectOption key={size} value={String(size)}>
                    {size} per page
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            {pageCount > 1 ? (
              <Pagination className="mx-0 w-auto justify-end">
                <PaginationContent>
                  {page > 1 ? (
                    <PaginationItem>
                      <PaginationPrevious href="#" onClick={goto(go, page - 1)} />
                    </PaginationItem>
                  ) : null}
                  {pageWindow(page, pageCount).map((entry, index) => (
                    <PaginationItem key={`${entry}-${index}`}>
                      {entry === "gap" ? (
                        <PaginationEllipsis />
                      ) : (
                        <PaginationLink
                          href="#"
                          onClick={goto(go, entry)}
                          isActive={entry === page}
                          aria-label={`Go to page ${entry}`}
                        >
                          {entry}
                        </PaginationLink>
                      )}
                    </PaginationItem>
                  ))}
                  {page < pageCount ? (
                    <PaginationItem>
                      <PaginationNext href="#" onClick={goto(go, page + 1)} />
                    </PaginationItem>
                  ) : null}
                </PaginationContent>
              </Pagination>
            ) : null}
          </div>
        </>
      )}
    </>
  );

  // `overflow-visible` undoes the Card master's own `overflow-hidden`: a clipping ancestor
  // makes `position: sticky` inert, so the tab strip would scroll away. Nothing sits on a
  // rounded corner here, so nothing needs the clip. Logged upstream.
  return (
    <Card variant="raised" className="gap-0 overflow-visible py-0">
      <div className={cn("flex flex-col gap-1 px-4 pt-4 pb-4", DESK_HEAD)}>
        <h2 className="text-title-s font-semibold text-foreground">Your filings</h2>
        <p className="text-body text-muted-foreground">
          Continue a draft, or check where each filing stands.
        </p>
      </div>

      <Tabs
        ref={tabsRef}
        style={heldHeight !== null ? { minHeight: heldHeight } : undefined}
        value={view.tab}
        onValueChange={(value) => {
          // More hands over a value no tab owns when nothing is folded behind it.
          if (!isQueueTab(value)) return;
          const tab = value;
          // The order belongs to the tab, so it resets with the tab; the search follows.
          switchTab(tab);
        }}
      >
        {/* The heading above is read once and scrolls away; the band pins. Under a
            finger it is the tabs alone. On a desk it carries the controls too, and once
            docked a card-coloured plate behind it reaches the page's edges and runs on
            under the column headings, with the one shadow beneath them all. */}
        <div ref={sentinel} aria-hidden />
        <div
          ref={band}
          data-docked={docked || undefined}
          className={cn(
            // z-20: rows lift their own controls to z-10 (the batch mark, buttons over the
            // row link); at an equal z they would paint over the band, later in the page.
            "sticky top-14 z-20 bg-card",
            cards && "border-b border-hairline px-4",
            !cards &&
              (tight ? "before:bottom-0 " : "before:-bottom-14 ") +
                "before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:-z-10 before:bg-card before:opacity-0 before:transition-[left,right,opacity,box-shadow] before:duration-300 before:ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:before:transition-none data-docked:before:-inset-x-8 data-docked:before:opacity-100 data-docked:before:shadow-overlay",
          )}
        >
          <div className={cn(!cards && "border-b border-hairline px-4", !cards && DESK_GUTTER)}>
            {/* Never a sideways scroll: what does not fit folds into More (owner, Sept 21). */}
            <OverflowTabsList
              aria-label="Filing states"
              value={view.tab}
              onSelect={(value) => {
                if (!isQueueTab(value)) return;
                switchTab(value);
              }}
              className="-ml-3 h-10 w-[calc(100%+--spacing(3))] justify-start rounded-none"
              triggerClassName="h-10 flex-none gap-2 text-body-compact"
              items={QUEUE_TABS.map((entry) => {
                // Each stage's whole count, whatever the Single/Bulk pills pick: the pills
                // split the open tab, and a count that changed with them changed every
                // tab's width, so the strip slid sideways on each pick.
                const count = ready ? String(everything[entry.id].length) : "–";
                return {
                  value: entry.id,
                  measure: count,
                  label: (
                    <>
                      {translateText(t, entry.label)}
                      <span className="tabular-nums text-muted-foreground">{count}</span>
                    </>
                  ),
                };
              })}
            />
          </div>
          {cards ? null : toolbar}
        </div>

        {/* One panel per tab so the tablist actually controls something; only the
            selected one mounts. */}
        {QUEUE_TABS.map((entry) => (
          <TabsContent key={entry.id} value={entry.id}>
            {body}
          </TabsContent>
        ))}
      </Tabs>
    </Card>
  );
}

function headingFor(column: ColumnId, layout: (typeof TAB_LAYOUT)[QueueTab]): React.ReactNode {
  switch (column) {
    case "ref":
      return layout.ref;
    case "parties":
      return "Parties";
    case "caseType":
      return "Case type";
    case "court":
      return "Court";
    case "info":
      return layout.info;
    case "progress":
      return "Last saved";
    case "action":
      return <span className="sr-only">Action</span>;
  }
}

function renderCell(
  column: ColumnId,
  row: QueueRow,
  onDiscard: (ids: string[]) => void,
  here: string,
  /** The first column holds the batch mark, so the Parties cell doesn't repeat it. */
  markInBox = false,
  /** Some row on the page has a bin: the others hold its width so every act lines up. */
  binSlot = false,
): React.ReactNode {
  switch (column) {
    case "ref":
      /* Not copyable: the row's stretched action link lies over this cell (see the
         z-index note on the checkbox), so a button here would be unreachable. With the
         affordance off there is no accessible name to give — and the heading it would
         borrow is "E-filing no." on one tab and "Case no." on the next. */
      return row.ref ? (
        <Identifier value={row.ref} copyable={false} className="font-medium" />
      ) : null;
    case "parties":
      return row.batch ? <BatchParties row={row} mark={!markInBox} /> : row.parties;
    case "caseType":
      return row.caseType ?? "—";
    case "court":
      return row.court || "—";
    case "info":
      if (row.count !== undefined) {
        /* A lone number reads as a badge rather than a stray digit. The chip is
           neutral — the count is a fact; the cure date under it is the status,
           and it keeps the destructive ink (ui-craft: one status cue per row). */
        return (
          <>
            <Badge variant="secondary" className="tabular-nums">
              {row.count}
            </Badge>
            {row.info.sub ? (
              <span className={cn("mt-1 block text-caption", TONE_CLASS[row.info.tone])}>
                {row.info.sub}
              </span>
            ) : null}
          </>
        );
      }
      return (
        <>
          {/* The date takes the tone too: inside the last two days it is the date that
              is urgent, not the caption. An NA reads muted — nothing to act on yet. */}
          <span
            className={cn(
              "block tabular-nums",
              row.info.lead === "NA" && "text-muted-foreground",
              row.info.tone !== "default" && TONE_CLASS[row.info.tone],
            )}
          >
            {row.info.lead}
          </span>
          {row.info.sub ? (
            <span className={cn("block text-caption", TONE_CLASS[row.info.tone])}>
              {row.info.sub}
            </span>
          ) : null}
        </>
      );
    case "progress":
      return row.progress ? <span className="tabular-nums">{row.progress.savedOn}</span> : "—";
    case "action":
      return (
        <div className="flex items-center justify-end gap-1">
          {row.action ? (
            <Button asChild variant="outline" size="sm">
              {/* The row's opener: a click anywhere on the row is handed to it
                  (`rowActivation`), so the button is only where it is visible. */}
              <Link href={withOrigin(row.action.href, here)} {...rowOpener}>
                {row.action.label}
                <ArrowRightIcon data-icon="inline-end" aria-hidden />
              </Link>
            </Button>
          ) : null}
          {row.discardable ? (
            <Button
              variant="ghost"
              size="icon-sm"
              className="relative z-10 text-muted-foreground hover:text-destructive"
              onClick={() => onDiscard([row.id])}
              aria-label={`Discard draft ${row.parties}`}
            >
              <Trash2Icon aria-hidden />
            </Button>
          ) : binSlot ? (
            // Drafts beside it have a bin; holding its width keeps every button on one edge.
            <span aria-hidden className="size-9 shrink-0" />
          ) : null}
        </div>
      );
  }
}

/**
 * A batch's Parties cell: the bulk mark and its B-number beside the complainant, and how
 * many of its cases are at this tab's stage, so it never reads as one case.
 */
function BatchMark() {
  return (
    <span
      className="relative z-10 flex size-6 items-center justify-center rounded-md bg-brand-muted text-brand-muted-foreground"
      aria-hidden
    >
      <Layers2Icon className="size-3.5" />
    </span>
  );
}

function BatchParties({ row, mark }: { row: QueueRow; mark: boolean }) {
  const b = row.batch!;
  return (
    <span className="flex items-center gap-3">
      {mark ? <BatchMark /> : null}
      <span className="flex min-w-0 flex-col">
        <span>
          {row.parties}
          <span className="font-mono font-normal text-muted-foreground"> · {b.number}</span>
          <span className="sr-only">, bulk batch</span>
        </span>
        {/* May wrap: on a narrow desk the table fits by this line taking two, never by
            scrolling sideways (the headings pin, so the table can't scroll). */}
        <span className="text-body-compact font-normal whitespace-normal text-muted-foreground tabular-nums">
          {b.cases}
        </span>
      </span>
    </span>
  );
}

function goto(go: (next: { page: number }) => void, page: number) {
  return (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    go({ page });
  };
}

function emptyTitle(tab: QueueTab): string {
  switch (tab) {
    case "drafts":
      return "No drafts yet";
    case "pendingSignature":
      return "Nothing out for signature";
    case "pendingPayment":
      return "Nothing awaiting the court fee";
    case "scrutiny":
      return "Nothing with the registry";
    case "returned":
      return "Nothing sent back";
    case "registered":
      return "No registered cases yet";
  }
}

function emptyHint(tab: QueueTab): string {
  switch (tab) {
    case "drafts":
      return "A filing you start is saved here until you submit it.";
    case "pendingSignature":
      return "A filing sent for signature stays here until every signature is in.";
    case "pendingPayment":
      return "A filing everyone has signed waits here until the court fee is paid.";
    case "scrutiny":
      return "Filings waiting on the registry's check will appear here.";
    case "returned":
      return "If scrutiny sends a filing back, it lands here with the defects to fix.";
    case "registered":
      return "Cases the court has numbered will appear here with their next hearing.";
  }
}
