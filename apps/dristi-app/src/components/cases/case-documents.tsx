"use client";

import { useMemo, useState, type MouseEvent, type ReactNode } from "react";
import { ChevronDownIcon, FileSearchIcon, FileTextIcon } from "lucide-react";

import { DocumentRecordDialog } from "@/components/cases/document-record-dialog";
import { DownloadFilingButton } from "@/components/cases/download-filing-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { RegisterFilter, RegisterSearch } from "@/components/cases/register-controls";
import {
  TABLE_CELL,
  TABLE_HEAD,
  TABLE_HEAD_ROW,
  tableBodyClass,
  tableRowClass,
} from "@/components/chrome/table-plate";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Label } from "@/components/ui/label";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DOCUMENTS_PAGE_SIZE,
  DOCUMENTS_PAGE_SIZES,
  DOCUMENT_FILTER_TYPES,
  DOCUMENT_SOURCES,
  documentKind,
  documentSrc,
  documentKindTitle,
  documentPageWindow,
  canMarkDocument,
  documentSourceLabel,
  documentTypeLabel,
  documentsFile,
  documentFromFiling,
  documentsFromApplication,
  documentsFromCourt,
  documentNotSubmitted,
  documentPeopleFromFilings,
  evidenceNumberShown,
  isDocumentKind,
  isDocumentsPageSize,
  personIdentity,
  selectDocuments,
  submittedByName,
  submittedBySideLabel,
  withProvisionalIds,
  type CaseDocument,
  type DocumentKind,
  type DocumentPerson,
  type DocumentsFile,
  type DocumentsPageSize,
} from "@/lib/cases/documents";
import { formatCaseDate, partiesLabel, type CaseRecord } from "@/lib/cases/types";
import { cn } from "@/lib/utils";
import { RegisterTrayCard, useOneOpen } from "@/components/cases/register-card";
import {
  REGISTER_CARDS_ONLY,
  REGISTER_CARDS_QUERY,
  REGISTER_FILTER_ROW,
  REGISTER_ROW_SEARCH,
  REGISTER_SWITCH,
  REGISTER_TABLE_ONLY,
  SHOW_MORE_STEP,
} from "@/components/cases/register-layout";
import { useMediaQuery } from "@/hooks/use-media-query";
import { displayName } from "@/lib/cases/names";
import { Identifier } from "@/components/chrome/identifier";
import { ApplicationRecordDialog } from "@/components/cases/application-record-dialog";
import {
  NeedsAction,
  SignAndPayDialogs,
  useFilingsRegister,
} from "@/components/cases/case-applications";
import { SignReviewDialog } from "@/components/cases/sign-review-dialog";
import { SubmitDocumentsDialog } from "@/components/cases/submit-documents-form";
import { MarkEvidenceDialog, useCanMarkEvidence } from "@/components/cases/mark-evidence-dialog";
import { evidenceMarksKey, parseEvidenceMarks } from "@/lib/cases/evidence-marks";
import {
  findDocumentSubmission,
  parseSavedDocumentSubmissions,
  savedDocumentSubmissionsKey,
  type SavedDocumentSubmission,
} from "@/lib/cases/saved-document-submissions";
import { useSessionValue } from "@/lib/cases/demo-session";
import { useOptionalCaseBail } from "@/components/cases/case-bail-flow";
import { useCaseReader } from "@/components/cases/case-reader";
import { BOND_ID, BOND_LITIGANT, BOND_SUBMITTED_ON } from "@/lib/bail/content";
import { localFileSrc } from "@/components/cases/pdf-viewer";
import {
  groupActions,
  type ActionEntry,
  type ApplicationRecord,
} from "@/lib/cases/application-record";
import { StatusLine } from "@/components/feedback";
import { useTranslations } from "next-intl";

type SubmitterOption = {
  value: string;
  label: string;
  role: string;
};

const headClass = TABLE_HEAD;
const cellClass = TABLE_CELL;
const filterBarClass = "flex flex-col gap-4 md:flex-row md:flex-wrap md:items-end";
const filterFieldClass = "min-w-0 w-full md:w-72";

/**
 * Case-wide register of individual files. Panel title sits above
 * Documents / Bail bonds (default Tabs; active uses text-primary). Make
 * filings stays the teal fill (Laws). Type groups stay in the filter
 * inside Documents — bail bonds are a sibling population, not a type.
 */
export function CaseDocuments({ record }: { record: CaseRecord }) {
  const file = useMemo(() => {
    try {
      return documentsFile(record);
    } catch {
      return null;
    }
  }, [record]);
  /* Memos and affidavits filed on the case come from the filings record the
     Applications tab reads, so a step taken on either shows on both. */
  const { register } = useFilingsRegister(record);
  /* What the court submitted from its own case page, already on the record. */
  const savedRaw = useSessionValue(savedDocumentSubmissionsKey(record.id));
  const fromCourt = useMemo(
    () => documentsFromCourt(parseSavedDocumentSubmissions(savedRaw)),
    [savedRaw],
  );

  if (!file) return <DocumentsError />;
  /* Its own tooltip provider: the court's case page has no app-wide one, and
     the Submitted by cell's tooltip threw there. */
  return (
    <TooltipProvider>
      <DocumentsReady
        record={record}
        file={file}
        filings={register?.documents ?? NO_FILINGS}
        applications={register?.applications ?? NO_FILINGS}
        fromCourt={fromCourt}
      />
    </TooltipProvider>
  );
}

const NO_FILINGS: ApplicationRecord[] = [];

const BOND_ROW_ID = "bail-bond-status";

/**
 * The demo bond as a Bail bonds row. The bail bond is the accused's, so it
 * is listed as their counsel's, or the accused's where no counsel is known.
 */
function bondDocument(record: CaseRecord, people: DocumentPerson[]): CaseDocument {
  const filer =
    people.find((person) => person.role === "Accused counsel") ??
    people.find((person) => person.role === "Accused");
  return {
    id: BOND_ROW_ID,
    filingId: BOND_ID,
    title: `Surety bail bond of ${BOND_LITIGANT.name}`,
    type: "bail-bond",
    submissionStatus: "pending-review",
    submittedOn: BOND_SUBMITTED_ON,
    submittedById: filer?.id ?? `${record.id}-accused`,
    source: "submission",
    linkedApplication: null,
    linkedHearing: null,
    provisionalId: null,
    evidenceNumber: null,
  };
}

export function DocumentsLoading() {
  const t = useTranslations();
  return (
    <DocumentsPanel busy switcher={<Skeleton className="h-10 w-64 rounded-lg" />}>
      <span className="sr-only" role="status">
        {t("casesCaseDocuments_loadingDocuments")}
      </span>
      <div className={filterBarClass}>
        <Skeleton className={cn("h-10 w-full", filterFieldClass)} />
        <Skeleton className={cn("h-10 w-full", filterFieldClass)} />
      </div>
      <Separator />
      <div className="flex flex-col gap-3">
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="h-12 w-full rounded-lg" />
        ))}
      </div>
    </DocumentsPanel>
  );
}

function DocumentsError() {
  const t = useTranslations();
  return (
    <DocumentsPanel>
      <StatusLine tone="error" still title={t("casesCaseDocuments_documentsCouldNotBeLoaded")}>
        {t("casesCaseDocuments_refreshThePageToTryAgain")}
      </StatusLine>
    </DocumentsPanel>
  );
}

function DocumentsReady({
  record,
  file,
  filings: filed,
  applications,
  fromCourt,
}: {
  record: CaseRecord;
  file: DocumentsFile;
  /** Memos and affidavits filed through the document submission flow. */
  filings: ApplicationRecord[];
  /** Applications this viewer may see; each submitted one, with its
   *  attachments, is on this register too (DSB-11, DSB-23). */
  applications: ApplicationRecord[];
  /** What a member of the court submitted (DSB-04). */
  fromCourt: { documents: CaseDocument[]; people: DocumentPerson[] };
}) {
  const t = useTranslations();
  const [kind, setKind] = useState<DocumentKind>("documents");
  const [typeIds, setTypeIds] = useState<string[]>([]);
  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [submitterIds, setSubmitterIds] = useState<string[]>([]);
  const [filingQuery, setFilingQuery] = useState("");
  const [pageSize, setPageSize] = useState<DocumentsPageSize>(DOCUMENTS_PAGE_SIZE);
  const [page, setPage] = useState(1);
  const cards = useMediaQuery(REGISTER_CARDS_QUERY);
  const [visible, setVisible] = useState(SHOW_MORE_STEP);
  const [recordOpen, setRecordOpen] = useState<CaseDocument | null>(null);

  /* A memo or affidavit not yet signed can take a new file (owner, Oct 8).
     Held for this visit, like every demo step. */
  const [replaced, setReplaced] = useState<Record<string, { label: string; src: string }>>({});
  const filings = useMemo(
    () =>
      filed.map((item) => (replaced[item.id] ? { ...item, documents: [replaced[item.id]] } : item)),
    [filed, replaced],
  );
  function replaceFile(item: ApplicationRecord, picked: File) {
    setReplaced((all) => ({
      ...all,
      [item.id]: { label: picked.name, src: localFileSrc(picked) },
    }));
  }

  /* The filed memos and affidavits are rows like any other; theirs open the
     filing itself, with its step (PM, Oct 8). */
  /* Every document carries its DOC-n (DSB-15). One still a draft or
     waiting for a signature is only under Needs attention (DSB-09). */
  /* What the court marked in this visit, over what the record already
     carries (DSB-14). */
  const marksRaw = useSessionValue(evidenceMarksKey(record.id));
  const documents = useMemo(() => {
    const marks = parseEvidenceMarks(marksRaw);
    return withProvisionalIds([
      ...filings.map(documentFromFiling),
      ...applications.flatMap(documentsFromApplication),
      ...fromCourt.documents,
      ...file.documents,
    ])
      .filter((document) => !documentNotSubmitted(document))
      .map((document) =>
        marks[document.id] ? { ...document, evidenceNumber: marks[document.id] } : document,
      );
  }, [filings, applications, fromCourt.documents, file.documents, marksRaw]);
  /* Marking is the court's, for a seat with the Evidence marker role
     (DSB-12, DSB-20). */
  /* The bond's own row under Bail bonds, opening its status (owner, Oct 29:
     Bond status left Make filings). Where it connects next is not designed,
     so the row keeps the flow reachable rather than inventing a home for it.
     The status view is the filer's, so the court's case page has no row. */
  const bail = useOptionalCaseBail();
  const court = useCaseReader() === "court";
  const bondRow = useMemo(
    () => (bail && !court ? bondDocument(record, file.people) : null),
    [bail, court, record, file.people],
  );
  const listed = useMemo(
    () => (bondRow ? [bondRow, ...documents] : documents),
    [bondRow, documents],
  );
  const canMark = useCanMarkEvidence();
  const [marking, setMarking] = useState<CaseDocument | null>(null);
  const onMark = canMark ? setMarking : undefined;
  const peopleById = new Map(
    [
      ...documentPeopleFromFilings([...filings, ...applications]),
      ...fromCourt.people,
      ...file.people,
    ].map((person) => [person.id, person]),
  );
  const [filingOpen, setFilingOpen] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<ApplicationRecord[]>([]);
  const [signing, setSigning] = useState<ApplicationRecord[]>([]);
  const [paying, setPaying] = useState<ApplicationRecord[]>([]);
  /* A document waiting for a signature is only here, never in the list
     (DSB-09), so a clerk's own, waiting on their advocate, is listed too:
     with no step of theirs, it says who it waits on. */
  const actions: ActionEntry[] = [
    ...groupActions(filings),
    ...filings
      .filter((item) => !item.step && item.waitingOn)
      .map((item) => ({ kind: "single" as const, key: item.id, application: item })),
  ];
  /* The review reads the batch as it is now, replaced files and all. */
  const reviewingNow = useMemo(
    () => reviewing.map((item) => filings.find((entry) => entry.id === item.id) ?? item),
    [reviewing, filings],
  );
  const openFiling = filings.find((item) => item.id === filingOpen) ?? null;

  /* Every row in the list is on the record, so every row opens as a document,
     with its DOC-n; a filing's own steps are reached from Needs attention. */
  function openRecord(document: CaseDocument) {
    if (document.id === BOND_ROW_ID && bail) {
      bail.openStatus();
      return;
    }
    setRecordOpen(document);
  }

  /* A draft reopens in Submit documents over this tab, its documents and
     files back in place. */
  const [resuming, setResuming] = useState<SavedDocumentSubmission | null>(null);

  /** As on Applications: one to sign opens what is signed; several open the
   *  review; payment goes straight to the fee. */
  function act(items: ApplicationRecord[]) {
    const [lead] = items;
    if (lead.step === "continue") {
      const saved = findDocumentSubmission(record.id, lead.id);
      if (saved) setResuming(saved);
    } else if (lead.step === "pay") setPaying(items);
    else if (lead.step === "sign") {
      if (items.length === 1) setFilingOpen(lead.id);
      else setReviewing(items);
    }
  }

  const kindDocuments = listed.filter((document) => documentKind(document.type) === kind);
  const submitterOptions = uniqueSubmitters(kindDocuments, peopleById);

  const typeOptions = DOCUMENT_FILTER_TYPES.map((item) => ({
    value: item.id,
    label: item.label,
  }));
  /* The sources this case's documents came through, in §10.1's order (DOC-08). */
  const sourceOptions = DOCUMENT_SOURCES.filter((item) =>
    kindDocuments.some((document) => document.source === item.id),
  ).map((item) => ({ value: item.id, label: item.label }));

  const selection = selectDocuments({
    /* The filters take any number of values, so they narrow the list here
       and the selector only handles kind, search and paging. */
    documents: listed.filter(
      (document) =>
        (typeIds.length === 0 || typeIds.includes(document.type)) &&
        (sourceIds.length === 0 || sourceIds.includes(document.source)) &&
        (submitterIds.length === 0 || submitterIds.includes(document.submittedById)),
    ),
    kind,
    typeId: null,
    submittedById: null,
    filingQuery,
    // Under a finger the list grows by "Show more" and has no pages (owner,
    // Sept 21); the table keeps its pager.
    pageSize: cards ? visible : pageSize,
    page: cards ? 1 : page,
  });

  const filtered =
    typeIds.length > 0 ||
    sourceIds.length > 0 ||
    submitterIds.length > 0 ||
    filingQuery.trim() !== "";
  const showTypeFilter = kind === "documents";

  function resetPage() {
    setPage(1);
    setVisible(SHOW_MORE_STEP);
  }

  function clearFilters() {
    setTypeIds([]);
    setSourceIds([]);
    setSubmitterIds([]);
    setFilingQuery("");
    resetPage();
  }

  function pageLink(nextPage: number) {
    return {
      href: "#",
      onClick: (event: MouseEvent<HTMLAnchorElement>) => {
        event.preventDefault();
        setPage(nextPage);
      },
    };
  }

  const switcher = (
    <KindTabs
      kind={kind}
      documentsCount={selection.documentsCount}
      bailBondsCount={selection.bailBondsCount}
      onKindChange={(next) => {
        setKind(next);
        setTypeIds([]);
        setSourceIds([]);
        setSubmitterIds([]);
        resetPage();
      }}
    />
  );

  /* Sits at the switcher row's right corner — the register-wide search the
     legacy screens keep beside Type, reduced to the one field the filter bar
     does not already cover. */
  const search = (
    <RegisterSearch
      label={t("casesCaseDocuments_searchByTitleOrId")}
      value={filingQuery}
      onChange={(next) => {
        setFilingQuery(next);
        resetPage();
      }}
    />
  );

  if (listed.length === 0) {
    return (
      <DocumentsPanel switcher={switcher}>
        <DocumentsEmpty
          icon={FileTextIcon}
          title={emptyTitle(kind, false)}
          description={emptyDescription(kind, false)}
        />
      </DocumentsPanel>
    );
  }

  return (
    <>
      <DocumentsPanel switcher={switcher}>
        {kind === "documents" && actions.length > 0 ? (
          <NeedsAction caseId={record.id} entries={actions} onAct={act} onOpen={setFilingOpen} />
        ) : null}
        {/* As on Applications: the controls sit on the table they narrow, a
            step clear of Needs attention, the search at the row's far end
            (owner, Oct 8). */}
        <div
          className={cn(REGISTER_FILTER_ROW, kind === "documents" && actions.length > 0 && "mt-4")}
        >
          {showTypeFilter ? (
            <RegisterFilter
              label={t("casesCaseDocuments_type")}
              values={typeIds}
              onChange={(next) => {
                setTypeIds(next);
                resetPage();
              }}
              options={typeOptions}
            />
          ) : null}
          {showTypeFilter ? (
            <RegisterFilter
              label={t("casesCaseDocuments_source")}
              values={sourceIds}
              onChange={(next) => {
                setSourceIds(next);
                resetPage();
              }}
              options={sourceOptions}
            />
          ) : null}
          <RegisterFilter
            label={t("casesCaseDocuments_submittedBy")}
            values={submitterIds}
            onChange={(next) => {
              setSubmitterIds(next);
              resetPage();
            }}
            options={submitterOptions}
          />
          {filtered ? (
            <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
              {t("casesCaseDocuments_clearFilters")}
            </Button>
          ) : null}
          <div className={REGISTER_ROW_SEARCH}>{search}</div>
        </div>

        {selection.total === 0 ? (
          <DocumentsEmpty
            icon={filtered ? FileSearchIcon : FileTextIcon}
            title={emptyTitle(kind, filtered)}
            description={emptyDescription(kind, filtered)}
          />
        ) : (
          <div className="flex flex-col gap-4">
            {/* The count sits as far from the filters as from the table. */}
            <div className="flex flex-wrap items-center gap-2">
              <p
                aria-live="polite"
                className="text-caption font-medium tabular-nums text-muted-foreground"
              >
                {matchingCountLabel(kind, selection.total, filtered)}
              </p>
            </div>

            <div className="overflow-x-auto">
              <div className={REGISTER_TABLE_ONLY}>
                <DocumentsTable
                  caption={documentKindTitle(kind)}
                  rows={selection.rows}
                  peopleById={peopleById}
                  onOpenRecord={openRecord}
                  onMark={onMark}
                />
              </div>
              {/* No inset of its own: the panel already pads it, and a second
                  16px left the cards floating in a box (owner, Sept 21). */}
              <div className={REGISTER_CARDS_ONLY}>
                <DocumentsItemList
                  rows={selection.rows}
                  peopleById={peopleById}
                  onOpenRecord={openRecord}
                  onMark={onMark}
                />
              </div>
            </div>

            {selection.total > selection.rows.length ? (
              <Button
                type="button"
                variant="outline"
                className={cn("w-full", REGISTER_CARDS_ONLY)}
                onClick={() => setVisible((count) => count + SHOW_MORE_STEP)}
              >
                {t("casesCaseDocuments_showMore")}
                <ChevronDownIcon data-icon="inline-end" aria-hidden />
              </Button>
            ) : null}

            <div
              className={cn(
                "flex-col gap-3 md:flex-row md:items-center md:justify-between",
                REGISTER_TABLE_ONLY,
                "md:pointer-fine:flex md:landscape:flex",
              )}
            >
              <div className="flex flex-wrap items-center gap-4">
                {selection.pageCount > 1 ? (
                  <p className="text-body-compact text-muted-foreground">
                    {t("casesCaseDocuments_showingFromTo", {
                      from: String(selection.from),
                      to: String(selection.to),
                    })}
                  </p>
                ) : null}
                <DocumentsPageSizeSelect
                  value={pageSize}
                  onChange={(size) => {
                    setPageSize(size);
                    resetPage();
                  }}
                />
              </div>
              {selection.pageCount > 1 ? (
                <Pagination className="mx-0 w-auto justify-start md:justify-end">
                  <PaginationContent>
                    {selection.page > 1 ? (
                      <PaginationItem>
                        <PaginationPrevious {...pageLink(selection.page - 1)} />
                      </PaginationItem>
                    ) : null}
                    {documentPageWindow(selection.page, selection.pageCount).map((entry, index) => (
                      <PaginationItem key={`${entry}-${index}`}>
                        {entry === "gap" ? (
                          <PaginationEllipsis />
                        ) : (
                          <PaginationLink
                            {...pageLink(entry)}
                            isActive={entry === selection.page}
                            aria-label={t("casesCaseDocuments_goToPageEntry", {
                              entry: String(entry),
                            })}
                          >
                            {entry}
                          </PaginationLink>
                        )}
                      </PaginationItem>
                    ))}
                    {selection.page < selection.pageCount ? (
                      <PaginationItem>
                        <PaginationNext {...pageLink(selection.page + 1)} />
                      </PaginationItem>
                    ) : null}
                  </PaginationContent>
                </Pagination>
              ) : null}
            </div>
          </div>
        )}
      </DocumentsPanel>
      <MarkEvidenceDialog
        caseId={record.id}
        document={marking}
        /* Every number given in the case, a case file item's included. */
        taken={[
          ...documents.map((document) => document.evidenceNumber),
          ...Object.values(parseEvidenceMarks(marksRaw)),
        ]}
        onOpenChange={(open) => {
          if (!open) setMarking(null);
        }}
      />
      <DocumentRecordDialog
        file={file}
        peopleById={peopleById}
        document={recordOpen}
        onOpenChange={setRecordOpen}
      />
      <ApplicationRecordDialog
        caseId={record.id}
        record={record}
        application={openFiling}
        onOpenChange={(open) => {
          if (!open) setFilingOpen(null);
        }}
        onAct={(item) => {
          setFilingOpen(null);
          if (item.step === "sign") setSigning([item]);
          else act([item]);
        }}
        onReplaceFile={replaceFile}
      />
      <SignReviewDialog
        record={record}
        applications={reviewingNow}
        onOpenChange={(open) => {
          if (!open) setReviewing([]);
        }}
        onSign={(items) => {
          setReviewing([]);
          setSigning(items);
        }}
        onReplaceFile={replaceFile}
      />
      {resuming ? (
        <SubmitDocumentsDialog
          key={resuming.id}
          open
          onOpenChange={(open) => {
            if (!open) setResuming(null);
          }}
          caseId={record.id}
          caseLine={
            <>
              <Identifier value={record.caseNumber} label={t("casesCaseDocuments_caseNumber")} />
              <span aria-hidden> · </span>
              {partiesLabel(record)}
            </>
          }
          resume={resuming}
          onSubmitted={() => setResuming(null)}
        />
      ) : null}
      <SignAndPayDialogs
        caseId={record.id}
        items={filings}
        signing={signing}
        onSigningChange={setSigning}
        paying={paying}
        onPayingChange={setPaying}
        onBack={(batch) => {
          if (batch.length === 1) setFilingOpen(batch[0].id);
          else setReviewing(batch);
        }}
      />
    </>
  );
}

function matchingCountLabel(kind: DocumentKind, total: number, filtered: boolean): string {
  const noun =
    kind === "bail-bonds"
      ? total === 1
        ? "bail bond"
        : "bail bonds"
      : total === 1
        ? "document"
        : "documents";
  if (!filtered) return `${total} ${noun}`;
  return total === 1 ? `1 ${noun} matches the filters` : `${total} ${noun} match the filters`;
}

function emptyTitle(kind: DocumentKind, filtered: boolean): string {
  if (filtered) {
    return kind === "bail-bonds"
      ? "No bail bonds matching filters"
      : "No documents matching filters";
  }
  return kind === "bail-bonds" ? "No bail bonds recorded" : "No documents recorded";
}

function emptyDescription(kind: DocumentKind, filtered: boolean): string {
  if (filtered) {
    return kind === "bail-bonds"
      ? "No bail bonds match the selected filters."
      : "No documents match the selected filters.";
  }
  return kind === "bail-bonds"
    ? "Bail bonds recorded for this case will appear here."
    : "Documents placed on the case record will appear here.";
}

function uniqueSubmitters(
  documents: CaseDocument[],
  peopleById: Map<string, DocumentPerson>,
): SubmitterOption[] {
  const seen = new Set<string>();
  const options: SubmitterOption[] = [];
  for (const document of documents) {
    if (seen.has(document.submittedById)) continue;
    seen.add(document.submittedById);
    const person = peopleById.get(document.submittedById);
    options.push({
      value: document.submittedById,
      label: person ? personIdentity(person) : document.submittedById,
      role: person?.role ?? "",
    });
  }
  return options.sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * One bounded documents region. Hover fill is cancelled — this panel is
 * not the action (Laws; same resting Card as Hearings).
 */
function DocumentsPanel({
  children,
  switcher,
  search,
  busy = false,
}: {
  children: ReactNode;
  switcher?: ReactNode;
  /** Filing-id search, seated at the switcher row's right corner. */
  search?: ReactNode;
  busy?: boolean;
}) {
  const t = useTranslations();
  return (
    <section className="min-w-0" aria-busy={busy || undefined}>
      <Card variant="raised" className="gap-4 hover:bg-card">
        <CardHeader>
          <div className="flex flex-col gap-3">
            <h2 className="text-body font-semibold">{t("casesCaseDocuments_documents")}</h2>
            {search ? (
              <div className="flex flex-col gap-3 md:pointer-fine:flex-row md:pointer-fine:items-center md:pointer-fine:justify-between md:landscape:flex-row md:landscape:items-center md:landscape:justify-between">
                {switcher}
                {search}
              </div>
            ) : (
              switcher
            )}
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">{children}</CardContent>
      </Card>
    </section>
  );
}

function KindTabs({
  kind,
  documentsCount,
  bailBondsCount,
  onKindChange,
}: {
  kind: DocumentKind;
  documentsCount: number;
  bailBondsCount: number;
  onKindChange: (kind: DocumentKind) => void;
}) {
  const t = useTranslations();
  return (
    <SegmentedControl
      type="single"
      size="compact"
      className={REGISTER_SWITCH}
      value={kind}
      onValueChange={(next) => {
        if (isDocumentKind(next)) onKindChange(next);
      }}
      aria-label={t("casesCaseDocuments_documentGroup")}
    >
      {/* The count is part of the label, in plain muted text, rather than a
          badge inside a control. */}
      <SegmentedControlItem
        value="documents"
        aria-label={t("casesCaseDocuments_documentsDocumentsCount", {
          documentsCount: String(documentsCount),
        })}
      >
        <span className="flex items-center gap-1.5">
          {t.rich("casesCaseDocuments_documentsDocumentsCount2", {
            documentsCount: String(documentsCount),
            span: (chunks) => (
              <span className="font-normal tabular-nums text-muted-foreground">{chunks}</span>
            ),
          })}
        </span>
      </SegmentedControlItem>
      <SegmentedControlItem
        value="bail-bonds"
        aria-label={t("casesCaseDocuments_bailBondsBailBondsCount", {
          bailBondsCount: String(bailBondsCount),
        })}
      >
        <span className="flex items-center gap-1.5">
          {t.rich("casesCaseDocuments_bailBondsBailBondsCount2", {
            bailBondsCount: String(bailBondsCount),
            span: (chunks) => (
              <span className="font-normal tabular-nums text-muted-foreground">{chunks}</span>
            ),
          })}
        </span>
      </SegmentedControlItem>
    </SegmentedControl>
  );
}

function DocumentsPageSizeSelect({
  value,
  onChange,
}: {
  value: DocumentsPageSize;
  onChange: (pageSize: DocumentsPageSize) => void;
}) {
  const t = useTranslations();
  return (
    <div className="flex items-center gap-2">
      <Label
        htmlFor="documents-page-size"
        className="text-body-compact font-normal text-muted-foreground"
      >
        {t("casesCaseDocuments_perPage")}
      </Label>
      <Select
        value={String(value)}
        onValueChange={(next) => {
          const size = Number.parseInt(next, 10);
          if (isDocumentsPageSize(size)) onChange(size);
        }}
      >
        <SelectTrigger id="documents-page-size" size="sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {DOCUMENTS_PAGE_SIZES.map((size) => (
            <SelectItem key={size} value={String(size)}>
              {size}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function DocumentsTable({
  caption,
  rows,
  peopleById,
  onOpenRecord,
  onMark,
}: {
  caption: string;
  rows: CaseDocument[];
  peopleById: Map<string, DocumentPerson>;
  onOpenRecord: (document: CaseDocument) => void;
  /** Set for an evidence marker: marks a document not yet marked. */
  onMark?: (document: CaseDocument) => void;
}) {
  const t = useTranslations();
  return (
    <Table>
      <TableCaption className="sr-only">{caption}</TableCaption>
      <TableHeader>
        <TableRow className={TABLE_HEAD_ROW}>
          <TableHead className={cn(headClass, "min-w-56")}>
            {t("casesCaseDocuments_document")}
          </TableHead>
          <TableHead className={cn(headClass, "min-w-40")}>
            {t("casesCaseDocuments_documentType")}
          </TableHead>
          <TableHead className={cn(headClass, "w-40")}>
            {t("casesCaseDocuments_submittedBy")}
          </TableHead>
          <TableHead className={cn(headClass, "w-36")}>
            {t("casesCaseDocuments_submittedOn")}
          </TableHead>
          <TableHead className={cn(headClass, "w-36")}>
            {t("casesCaseDocuments_evidenceNumber")}
          </TableHead>
          <TableHead className={cn(headClass, "w-32")}>{t("casesCaseDocuments_actions")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className={tableBodyClass()}>
        {rows.map((document) => (
          <TableRow
            key={document.id}
            className={cn(tableRowClass(), "cursor-pointer")}
            onClick={() => onOpenRecord(document)}
          >
            <TableCell className={cn(cellClass, "min-w-0 whitespace-normal")}>
              <p className="font-medium text-foreground">{document.title}</p>
              {/* The source, a step below the title at a note's weight, and
                  nothing else: no identifier under the title (DSB-08, DSB-22). */}
              <p className="mt-1 text-caption font-normal text-muted-foreground">
                {documentSourceLabel(document.source)}
              </p>
            </TableCell>
            <TableCell className={cn(cellClass, "min-w-0 whitespace-normal")}>
              {documentTypeLabel(document.type)}
            </TableCell>
            <TableCell className={cn(cellClass, "min-w-0 whitespace-normal")}>
              <SubmittedByCell document={document} peopleById={peopleById} />
            </TableCell>
            <TableCell className={cn(cellClass, "whitespace-nowrap")}>
              <SubmittedOn document={document} />
            </TableCell>
            <TableCell className={cn(cellClass, "whitespace-nowrap")}>
              <EvidenceNumber document={document} />
            </TableCell>
            <TableCell className={cellClass}>
              {/* The row itself opens the record; the one column action is the
                  download. Icon-only with the label on hover/focus, per the
                  Aug 31 correction round (legacy's three-dot menu held only
                  Download). */}
              <div className="flex items-center gap-1">
                <DownloadFilingButton
                  label={t("casesCaseDocuments_downloadFilingTitle", { title: document.title })}
                  tooltip={t("casesCaseDocuments_downloadFiling")}
                  href={documentSrc(document)}
                />
                {onMark && !document.evidenceNumber && canMarkDocument(document) ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={t("casesCaseDocuments_markAsEvidenceTitle", {
                      title: document.title,
                    })}
                    onClick={(event) => {
                      event.stopPropagation();
                      onMark(document);
                    }}
                  >
                    {t("casesCaseDocuments_mark")}
                  </Button>
                ) : null}
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** The filing date, or, for a memo or affidavit the filer has yet to sign
 *  or pay for, that it has not gone in. */
function SubmittedOn({ document }: { document: CaseDocument }) {
  const t = useTranslations();
  return documentNotSubmitted(document) ? (
    <span className="text-muted-foreground">{t("casesCaseDocuments_notSubmitted")}</span>
  ) : (
    <>{formatCaseDate(document.submittedOn)}</>
  );
}

function SubmittedByCell({
  document,
  peopleById,
}: {
  document: CaseDocument;
  peopleById: Map<string, DocumentPerson>;
}) {
  const side = submittedBySideLabel(document, peopleById);
  const advocate = displayName(submittedByName(document, peopleById));

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="justify-start px-2 text-body-compact"
          aria-label={`${side}, ${advocate}`}
        >
          {side}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{advocate}</TooltipContent>
    </Tooltip>
  );
}

/**
 * The title is the control; the card is only its hit area, covered via
 * `after:` the way case rows do it. Wrapping the whole card in a button
 * would flatten status, evidence, date and submitter into one label and
 * nest block elements inside a button. Focus lands on the title but the
 * ring is drawn on the card, so what is about to open is what is outlined.
 */
function DocumentsItemList({
  rows,
  peopleById,
  onOpenRecord,
  onMark,
}: {
  rows: CaseDocument[];
  peopleById: Map<string, DocumentPerson>;
  onOpenRecord: (document: CaseDocument) => void;
  onMark?: (document: CaseDocument) => void;
}) {
  const t = useTranslations();
  const tray = useOneOpen<string>();
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((document) => (
        <li key={document.id}>
          <RegisterTrayCard
            title={document.title}
            open={tray.isOpen(document.id)}
            onOpenChange={tray.toggle(document.id)}
            actions={
              <>
                {onMark && !document.evidenceNumber && canMarkDocument(document) ? (
                  <Button type="button" variant="outline" onClick={() => onMark(document)}>
                    {t("casesCaseDocuments_markAsEvidence")}
                  </Button>
                ) : null}
                {/* The bond's row opens its status, not a document record. */}
                <Button type="button" onClick={() => onOpenRecord(document)}>
                  {document.id === BOND_ROW_ID
                    ? t("casesCaseDocuments_viewBondStatus")
                    : t("casesCaseDocuments_viewDocument")}
                </Button>
              </>
            }
          >
            {/* Under the title's stretched hit area, so the face only: the
                source and nothing else (DSB-08). */}
            <p className="-mt-2 text-caption text-muted-foreground">
              {documentSourceLabel(document.source)}
            </p>
            {/* Under the hairline, the filing facts: type and date, then who. */}
            <div className="flex flex-col gap-0.5 border-t border-hairline pt-3">
              <p className="text-body-compact text-foreground">
                {documentTypeLabel(document.type)}
                <span className="text-muted-foreground">
                  <span aria-hidden> · </span>
                  <span className="tabular-nums">
                    <SubmittedOn document={document} />
                  </span>
                </span>
              </p>
              <p className="text-caption text-muted-foreground">
                {submittedBySideLabel(document, peopleById)}
                <span aria-hidden> · </span>
                {displayName(submittedByName(document, peopleById))}
              </p>
              {/* The Evidence number column, as the card's last fact. */}
              {evidenceNumberShown(document) ? (
                <p className="mt-1.5 flex items-center gap-1.5 text-caption text-muted-foreground">
                  {t("casesCaseDocuments_evidenceNumber")}
                  <EvidenceNumber document={document} copyable={false} />
                </p>
              ) : null}
            </div>
          </RegisterTrayCard>
        </li>
      ))}
    </ul>
  );
}

/**
 * The provisional DOC-n until the court marks it; the evidence number in its
 * place after (DSB-10). A mark is the court's act on the document, so it
 * reads as a badge; the DOC-n is only an identifier.
 */
function EvidenceNumber({
  document,
  copyable = true,
}: {
  document: CaseDocument;
  copyable?: boolean;
}) {
  const t = useTranslations();
  if (document.evidenceNumber) {
    return (
      <Badge
        variant="secondary"
        aria-label={t("casesCaseDocuments_markedAsEvidenceEvidenceNumber", {
          evidenceNumber: document.evidenceNumber,
        })}
      >
        <Identifier
          value={document.evidenceNumber}
          label={t("casesCaseDocuments_evidenceNumberLabel")}
          copyable={false}
        />
      </Badge>
    );
  }
  if (!document.provisionalId) {
    return <span className="text-muted-foreground">—</span>;
  }
  return (
    <Identifier
      value={document.provisionalId}
      label={t("casesCaseDocuments_documentId")}
      copyable={copyable}
    />
  );
}

function DocumentsEmpty({
  icon: Icon,
  title,
  description,
}: {
  icon: typeof FileTextIcon;
  title: string;
  description?: string;
}) {
  return (
    <Empty className="border border-dashed border-border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden />
        </EmptyMedia>
        <EmptyTitle className="text-body font-semibold">{title}</EmptyTitle>
        {description ? <EmptyDescription>{description}</EmptyDescription> : null}
      </EmptyHeader>
    </Empty>
  );
}
