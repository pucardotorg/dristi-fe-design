"use client";

import * as React from "react";
import { CalendarCheck2Icon, SearchXIcon } from "lucide-react";

import { CounselCell } from "@/components/employee/counsel-cell";
import { CourtDataState } from "@/components/employee/court-data-state";
import { ListFooter } from "@/components/employee/list-footer";
import { QueueAnnouncer } from "@/components/employee/queue-announcer";
import { CourtFilters, CourtSortSelect } from "@/components/employee/court-filters";
import { NotBuiltDialog } from "@/components/employee/not-built-dialog";
import { ScheduleTable } from "@/components/employee/schedule-table";
import { QueueItemRow } from "@/components/employee/queue-item-row";
import { rowOpener, rowOpenerClass } from "@/lib/employee/row-activation";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { causeTitle, counselFor, PAGE_SIZE, type HearingsPageSize } from "@/lib/employee/hearings";
import {
  caseStageLabel,
  filterSchedulingCases,
  CASE_STAGES,
  EMPTY_SCHEDULE_FILTERS,
  type ScheduleFilters,
  type SchedulingCase,
} from "@/lib/employee/schedule";
import { useSchedulingCases } from "@/lib/employee/use-court-data";
import { Identifier } from "@/components/chrome/identifier";
import { caseSorts, sortOptions, sortRows, type CourtSortSpec } from "@/lib/employee/court-sort";
import { useTranslations } from "next-intl";

type ScheduleSort = "newest" | "oldest" | "name";

/** Oldest case first: the register order, read off the case number on each row. */
const SCHEDULE_SORTS: CourtSortSpec<SchedulingCase, ScheduleSort>[] = (() => {
  const [newest, oldest, name] = caseSorts<SchedulingCase>();
  return [oldest, newest, name];
})();

/**
 * Schedule hearing — the matters this court owes a date.
 *
 * Deliberately the same screen as `HearingsScreen`, one row down the rail: the page title
 * stands on the page, and **one** lifted panel holds the filters, the table and the
 * pagination footer together. Same panel recipe, same `gap-6` / `p-6`, same table
 * treatment, same footer — literally the same footer component. A bench moving between
 * "Today's hearings" and "Schedule hearing" is looking at one court's work at two moments,
 * and should not have to re-learn the furniture in between.
 *
 * What differs is only what the two lists actually are. There is no hearing date to filter
 * by here — that is the thing these matters are missing — so the day picker is gone and
 * the stage of the case takes its place. The search is wider than the cause list's: it
 * reaches counsel as well as the cause and the number, because that is the question this
 * queue gets asked.
 */
export function ScheduleScreen() {
  const t = useTranslations();
  const { data: waiting, status, reload } = useSchedulingCases();
  /* One state, not a draft and an applied one: the list answers the controls as they
     are used — every one of them, so the screen has a single rule rather than a live
     one and a deferred one. Every change resets to page one; the old Search button did
     that, and a keystroke that narrows the list to four rows must not leave the reader
     on page three of nothing. */
  const [filters, setFilters] = React.useState<ScheduleFilters>(EMPTY_SCHEDULE_FILTERS);
  const [pageSize, setPageSize] = React.useState<HearingsPageSize>(PAGE_SIZE);
  const [page, setPage] = React.useState(1);
  /* The row a clerk opened. Scheduling itself is not built, so opening a matter lands on
     the shared not-built end state rather than a flow that is not there. */
  const [open, setOpen] = React.useState<SchedulingCase | null>(null);

  const [sort, setSort] = React.useState<ScheduleSort>("oldest");

  const rows = sortRows(filterSchedulingCases(waiting, filters), SCHEDULE_SORTS, sort);

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * pageSize;
  const pageRows = rows.slice(start, start + pageSize);
  const isFiltered = filters.stage !== "all" || filters.query !== "";

  function changeFilters(next: ScheduleFilters) {
    setFilters(next);
    setPage(1);
  }

  function clearFilters() {
    changeFilters(EMPTY_SCHEDULE_FILTERS);
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-8 p-6 md:p-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-title text-balance font-semibold">
          {t("scheduleScreen_scheduleHearing")}
        </h1>
        {/* The count is the whole point of the queue, so the supporting line carries it
            rather than restating the title. Singular is spelled out because "1 matters"
            is the kind of thing a court notices. */}
        {status === "ready" ? (
          <p className="text-body text-muted-foreground">
            {waiting.length === 1
              ? t("scheduleScreen_1MatterIsWaitingForA")
              : t("scheduleScreen_lengthMattersAreWaitingForA", {
                  length: String(waiting.length),
                })}
          </p>
        ) : null}
      </header>

      {/* One panel: filters, list and footer are one unit of work, so they share one
          lifted sheet — the same recipe the cause list and the cases panel use. Nothing
          inside draws a second frame. */}
      <section className="flex min-w-0 flex-col gap-6 rounded-xl border border-hairline bg-card shadow-raised p-6">
        <ScheduleFiltersRow
          filters={filters}
          onChange={changeFilters}
          onClear={clearFilters}
          trailing={
            <CourtSortSelect
              id="schedule-sort"
              value={sort}
              options={sortOptions(SCHEDULE_SORTS)}
              onChange={(next) => {
                setSort(next);
                setPage(1);
              }}
            />
          }
        />

        {/* Mounted whatever the list is doing, including empty — see `QueueAnnouncer`. */}
        <QueueAnnouncer
          from={start + 1}
          to={start + pageRows.length}
          total={status === "ready" ? rows.length : null}
        />

        {status !== "ready" ? (
          <CourtDataState status={status} onRetry={reload} />
        ) : pageRows.length === 0 ? (
          <ScheduleEmpty isFiltered={isFiltered} onClear={clearFilters} />
        ) : (
          <div className="flex min-w-0 flex-col gap-4">
            {/* min-w-0 lets this flex item shrink below the table's content width, so a
                wide table scrolls inside the panel instead of pushing the page sideways. */}
            <div className="min-w-0 overflow-x-auto">
              {/* Four columns do not survive a phone. Below `md` the same rows stack as
                  items — the cause list's own answer. */}
              <div className="hidden md:block">
                <ScheduleTable rows={pageRows} onOpen={setOpen} />
              </div>
              <div className="md:hidden">
                <ScheduleItemList rows={pageRows} onOpen={setOpen} />
              </div>
            </div>

            <ListFooter
              id="schedule-page-size"
              from={start + 1}
              to={start + pageRows.length}
              total={rows.length}
              page={currentPage}
              pageCount={pageCount}
              onPageChange={setPage}
              pageSize={pageSize}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          </div>
        )}
      </section>

      <NotBuiltDialog
        item={open ? causeTitle(open) : null}
        opens="the scheduling flow"
        open={open !== null}
        onOpenChange={(next) => {
          if (!next) setOpen(null);
        }}
      />
    </div>
  );
}

/**
 * Stage and free text, then apply — the reference's two controls, laid out the way the
 * cause list lays out its four.
 *
 * Every control carries a visible label. The reference labels none of them, leaning on
 * placeholders instead, which the accessibility floor treats as a defect rather than a
 * style (ACCESSIBILITY §12: placeholders may hint format, they are not labels) — so the
 * labels are the deviation, and the smallest one available.
 *
 * "Search" is the teal one here. The Ration Teal Law allows one strong action per view
 * and it is spent on the loudest thing present: there is nothing above the filters, and
 * the reference paints Search as the primary. Today's hearings spends the same allowance
 * the same way.
 */
function ScheduleFiltersRow({
  filters,
  onChange,
  onClear,
  trailing,
}: {
  filters: ScheduleFilters;
  onChange: (filters: ScheduleFilters) => void;
  onClear: () => void;
  /** The list's sort control (`CourtSortSelect`), at the end of the row. */
  trailing?: React.ReactNode;
}) {
  const t = useTranslations();
  return (
    <CourtFilters
      search={{
        label: t("scheduleScreen_searchCases"),
        value: filters.query,
        onChange: (query) => onChange({ ...filters, query }),
        placeholder: t("scheduleScreen_caseNameNumberOrAdvocate"),
      }}
      fields={[
        {
          id: "schedule-stage",
          label: t("scheduleScreen_stage"),
          value: filters.stage,
          all: "all",
          allLabel: t("scheduleScreen_allStages"),
          options: CASE_STAGES.map((stage) => ({
            value: stage.id,
            label: stage.label,
          })),
          onApply: (value) => onChange({ ...filters, stage: value as ScheduleFilters["stage"] }),
        },
      ]}
      trailing={trailing}
      onClearAll={onClear}
    />
  );
}

/**
 * Why the list is empty, and what to do about it.
 *
 * Two different facts, so two different states: a filter that matched nothing is a dead
 * end with an action worth offering, while an empty queue is the court being up to date —
 * the one screen in this app where nothing to show is the good outcome, and it should read
 * that way rather than as a failure. Borderless and unpadded; the panel is already the
 * frame.
 */
function ScheduleEmpty({ isFiltered, onClear }: { isFiltered: boolean; onClear: () => void }) {
  const t = useTranslations();
  return (
    <Empty className="border-0 p-0">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          {isFiltered ? <SearchXIcon aria-hidden /> : <CalendarCheck2Icon aria-hidden />}
        </EmptyMedia>
        <EmptyTitle className="text-title-s font-semibold">
          {isFiltered
            ? t("scheduleScreen_noMattersMatchTheseFilters")
            : t("scheduleScreen_everythingIsListed")}
        </EmptyTitle>
        <EmptyDescription className="text-body">
          {isFiltered
            ? t("scheduleScreen_noMatterWaitingForADate")
            : t("scheduleScreen_everyCaseBeforeThisCourtAlready")}
        </EmptyDescription>
      </EmptyHeader>
      {isFiltered ? (
        <EmptyContent>
          <Button variant="outline" onClick={onClear}>
            {t("scheduleScreen_clearFilters")}
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  );
}

/**
 * The same rows below `md`, stacked.
 *
 * A queue read on a phone is still the cause, its number and where the case has reached —
 * the columns that only support scanning drop to a caption line rather than forcing a
 * five-column table through a 375px screen.
 */
function ScheduleItemList({
  rows,
  onOpen,
}: {
  rows: SchedulingCase[];
  onOpen: (matter: SchedulingCase) => void;
}) {
  const t = useTranslations();
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((matter) => (
        <QueueItemRow key={matter.id} className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onOpen(matter)}
            {...rowOpener}
            className={cn(rowOpenerClass, "min-w-0")}
          >
            <span className="sr-only">{t("scheduleScreen_open")} </span>
            {causeTitle(matter)}
          </button>
          <p className="text-caption text-muted-foreground">
            <Identifier value={matter.caseNumber} label={t("scheduleScreen_caseNumber")} /> ·{" "}
            {caseStageLabel(matter.stage)}
          </p>
          {/* Comfortable, not dense: on a phone the +N chip gets the full 40×40 target,
              and a tap opens the same list the pointer hover does. */}
          <CounselCell
            complainant={counselFor(matter, "complainant").map((counsel) => counsel.name)}
            accused={counselFor(matter, "accused").map((counsel) => counsel.name)}
          />
        </QueueItemRow>
      ))}
    </ul>
  );
}
