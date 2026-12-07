"use client";

import { notify } from "@/components/ui/notify";
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CircleXIcon,
  DownloadIcon,
  EyeIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  FlaskConicalIcon,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

import { aiModeFrom } from "@/lib/bulk/ai-review";
import type { CaseExtraction } from "@/lib/bulk/case-doc";
import { advocatesMissing, apiComplainantOf, complainantName, partiesOf } from "@/lib/bulk/parties";
import { useFiling } from "@/lib/filing/store";
import {
  autoMap,
  buildRequest,
  followsTemplate,
  readWorkbook,
  rowNumberOf,
  rowsThatCannotBeCreated,
  unknownValues,
  unmatchedRequired,
  type ColumnMap,
  type InstanceCounts,
  type RowProblem,
  type ValueMap,
  type Workbookish,
} from "@/lib/bulk/excel";
import { matchTemplateHeader, type ListName } from "@/lib/bulk/excel-spec";
import { useSetupKeeper } from "./setup-keeper";
import { uploadAgainFor } from "@/lib/bulk/setup-repository";
import { money } from "@/lib/filing/format";
import type { FilingDraft, StoredFileRef } from "@/lib/filing/types";
import type { FactsPicks } from "@/lib/bulk/types";
import type { ApiBatchRequest } from "@/lib/bulk/contract";
import { cn } from "@/lib/utils";
import { useCourt } from "@/components/court/court-provider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

import { downloadTemplate } from "./batches-screen";
import { FilingFooter } from "@/components/filing/filing-footer";
import { FilingPageHeader } from "@/components/filing/filing-page-header";
import { FilingMain } from "@/components/filing/filing-shell";

import {
  ColumnMapping,
  focusNextToMatch,
  leaveRestForLater,
  MAP_INTRO,
  mappingLeft,
  mappingTally,
} from "./column-mapping";
import { ValueMapping, ValuesProgress, VALUES_INTRO, VALUES_TITLE } from "./value-mapping";
import { useGujarat } from "./court-guard";
import {
  defaultFormat,
  formatForFiler,
  readDetailsFormats,
  serverDetailsFormats,
  subscribeToDetailsFormats,
} from "@/lib/filing/details-formats";
import {
  CheckCard,
  FactsCard,
  FactsLine,
  FactsQuestion,
  checkCounts,
  useCheckCases,
  withoutOwn,
} from "./check-step";
import { NO_PICKS, pickBatch } from "./facts-cases";
import { FileDrop } from "./file-drop";
import { FormatChoice, FORMAT_STEPS, type UploadFormat } from "./format-choice";
import { bulkFetch } from "./api";
import { BatchFacts, withMore } from "./batch-screen";
import { setupHref, uploadHref, useReportUploadState, type UploadStep } from "./setup-flow";
import { StatusMark } from "@/components/feedback";
import { StatusLine } from "@/components/feedback";

/** The rows left out, as a CSV in the file's own columns with the reason first, to fix and upload. */
function downloadRows(book: Workbookish, rows: RowProblem[], fileName: string) {
  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [
    ["Why it was left out", "Row", ...book.cases.headers],
    ...rows.map((x) => [x.why, String(x.row), ...book.cases.rows[x.index]]),
  ].map((r) => r.map((v) => cell(v ?? "")).join(","));
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `rows-to-fix-${fileName.replace(/\.[^.]+$/, "")}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/** A file without a column for any of these can't make cases (owner and PM, 2026-11-04). */
const CORE_COLUMNS = ["accusedName", "chequeNumber", "chequeAmount"];

/** A numbered step of the template's two (download, fill and upload). */
function StepNumber({ n }: { n: number }) {
  return (
    <span
      aria-hidden
      className="flex size-7 items-center justify-center rounded-full bg-brand-muted text-body-compact font-semibold text-brand-muted-foreground"
    >
      {n}
    </span>
  );
}

/** The demo spreadsheets the upload offers, from `public/samples/` (`scripts/bulk-demo-files.mts`). */
const SAMPLES = [
  { key: "tata-capital-bulk-filing-template.xlsx", label: "Sample 1: the filled template" },
  { key: "tata-capital-recovery-mis.xlsx", label: "Sample 2: a lender's own export" },
  {
    key: "tata-capital-template-with-stories.xlsx",
    label: "Sample 3: the template, some rows with their own facts",
  },
  {
    key: "sahyog-collections-ni138-dump.xlsx",
    label: "Sample 4: a collection agency's messy export",
  },
] as const;

/**
 * The same three at scale, 300 cases each (owner, 2026-11-16), from `lib/bulk/sandbox-scale.ts`:
 * to see how every step holds up at the size a recovery team files.
 */
const SCALE_SAMPLES = [
  {
    key: "scale-300-clean-template.xlsx",
    label: "300 cases, a well-kept book",
    detail: "The template · nearly all go through",
  },
  {
    key: "scale-300-lender-export-with-gaps.xlsx",
    label: "300 cases with gaps",
    detail: "A lender's export · matching, rows left out",
  },
  {
    key: "scale-300-every-edge.xlsx",
    label: "300 cases, every edge",
    detail: "The template · two accused or cheques, own facts",
  },
] as const;

/**
 * A spreadsheet read as soon as it is chosen, so the Excel file step can say whether it is
 * the template before Continue, rather than the file deciding the path unseen (owner,
 * 2026-11-20). Kept for the file it was read from.
 */
type Checked = {
  file: File;
  book: Workbookish;
  follows: boolean;
  /** Named columns, and how many of them are not template columns. */
  named: number;
  foreign: number;
  /** Required template columns it has none of, when every column it has is a template one. */
  absent: number;
};

type ReadingRow = {
  name: string;
  state: "waiting" | "reading" | "done" | "failed";
  /** What was read from it: accused, cheque, amount. */
  found?: string;
};

/** The documents being read, each as it is done, with what was found in it. */
function ReadingCard({ rows }: { rows: ReadingRow[] }) {
  const done = rows.filter((r) => r.state === "done").length;
  return (
    <Card variant="raised" className="max-w-3xl gap-0 py-0">
      <CardHeader className="gap-3 px-6 py-6">
        <CardTitle className="flex items-center gap-2 text-body font-semibold">
          <Spinner className="size-4 text-primary" />
          Reading {rows.length} document{rows.length === 1 ? "" : "s"}
        </CardTitle>
        <Progress
          value={(done / rows.length) * 100}
          aria-label={`${done} of ${rows.length} read`}
        />
        <CardDescription className="tabular-nums" aria-live="polite">
          {done} of {rows.length} read
        </CardDescription>
      </CardHeader>
      <ul className="flex max-h-[50dvh] flex-col divide-y divide-hairline overflow-y-auto border-t border-hairline">
        {rows.map((r) => (
          <li
            key={r.name}
            className={cn(
              "flex items-center gap-3 px-6 py-3 transition-colors",
              r.state === "reading" && "bg-accent",
            )}
          >
            <span className="flex size-5 shrink-0 items-center justify-center">
              {r.state === "done" ? (
                <StatusMark size={20} still label="Read" />
              ) : r.state === "reading" ? (
                <Spinner className="size-4 text-primary" aria-label="Reading" />
              ) : r.state === "failed" ? (
                <StatusMark tone="error" size={20} still label="Not read" />
              ) : (
                <FileTextIcon className="size-4 text-muted-foreground" aria-label="Waiting" />
              )}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span
                className={cn(
                  "truncate text-body-compact",
                  r.state === "waiting" ? "text-muted-foreground" : "font-medium",
                )}
              >
                {r.name}
              </span>
              {r.state === "reading" ? (
                <Skeleton className="mt-1 h-3 w-2/3" />
              ) : r.found ? (
                <span className="truncate text-caption text-muted-foreground tabular-nums">
                  {r.found}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Case documents, as opposed to a sheet. */
const DOC = /\.(docx|pdf|txt)$/i;

/** What Create sends: the rows that can be cases, the batch's parties and its facts. */
function makeRequest({
  book,
  setup,
  cannot,
  map,
  values,
  counts,
  fileName,
  factsHtml,
  factsId,
  everyCase,
  picks,
  court,
}: {
  book: Workbookish;
  setup: FilingDraft;
  cannot: RowProblem[];
  map: ColumnMap;
  values: ValueMap;
  counts: InstanceCounts;
  fileName: string;
  factsHtml: string;
  factsId: string | undefined;
  /** The batch's text replaces rows' own text too (setups kept before case-by-case picks). */
  everyCase: boolean;
  /** Each case's facts as chosen on Facts of the case. */
  picks: FactsPicks;
  court: NonNullable<ApiBatchRequest["detailsFormat"]>["court"];
}) {
  const parties = partiesOf(setup);
  const left = new Set(cannot.map((x) => x.index));
  const usable: Workbookish = {
    cases: { ...book.cases, rows: book.cases.rows.filter((_, i) => !left.has(i)) },
  };
  const hasFacts = !!factsHtml.replace(/<[^>]*>|&nbsp;/g, "").trim();
  const request = buildRequest(
    usable,
    map,
    values,
    {
      complainant: apiComplainantOf(parties),
      barNumbers: parties.advocates.map((a) => a.barNumber),
      // Asked with the complainants on Common details (BLK-05).
      adr: setup.adr.adr,
      fileName,
      detailsFormat: hasFacts
        ? {
            id: factsId ?? "batch",
            html: factsHtml,
            court,
            everyCase,
            ...(picks.batchFor.length ? { batchFor: picks.batchFor } : {}),
          }
        : undefined,
    },
    counts,
  );
  if (Object.keys(picks.written).length) request.factsFor = picks.written;
  return { request, parties };
}

/**
 * The upload's own steps, after the Complainant, Advocate and Documents sections it shares
 * the filing's frame with (`setup-flow.tsx`): the file, its columns matched only if it is
 * not the template, list values matched only if some are not in the lists, then review and
 * create the batch. Every case lands as a draft; documents come after. Which step is on
 * screen is in the address (`?step=`), so the sections rail can link to each.
 */
export function UploadScreen() {
  const ready = useGujarat();
  const router = useRouter();
  // The batch's complainants and advocates, set on the setup's sections before the file
  // (`setup-flow.tsx`): this screen is one of the setup's own.
  const { draft: setup } = useFiling();
  const setupId = setup.id;
  // The facts of the case (PRY-1) the cases without their own start with: until the filer
  // touches it, the default template's text (else the first, the system's own), already
  // written in; then whatever they made of it, including nothing.
  const [factsChoice, setFactsChoice] = React.useState<{
    id: string | undefined;
    html: string;
  } | null>(null);
  // Whether the batch's facts replace rows' own text: asked on leaving Facts when rows
  // bring some (owner, 2026-11-12); `null` until answered, then remembered.
  const [everyCase, setEveryCase] = React.useState<boolean | null>(null);
  // Each case's facts as chosen on Facts of the case, case by case (owner, 2026-11-17).
  const [factsPicks, setFactsPicks] = React.useState<FactsPicks>(NO_PICKS);
  const [askFacts, setAskFacts] = React.useState(false);
  const formats = React.useSyncExternalStore(
    subscribeToDetailsFormats,
    readDetailsFormats,
    serverDetailsFormats,
  );
  const firstTemplate = defaultFormat(formats) ?? formats[0];
  const factsId = factsChoice ? factsChoice.id : firstTemplate?.id;
  const factsHtml = factsChoice?.html ?? (firstTemplate ? formatForFiler(firstTemplate) : "");
  const [files, setFiles] = React.useState<File[]>([]);
  const file = files[0] ?? null;
  // With AI on, a Word file or PDF per case can stand in for the sheet: each is read into
  // the template's columns, and the rest of the upload is the same.
  const { profile, court } = useCourt();
  const ai = aiModeFrom(useSearchParams().get("ai"), profile.aiMode);
  const docs = files.length > 0 && files.every((f) => DOC.test(f.name));
  const [reading, setReading] = React.useState<ReadingRow[] | null>(null);
  const [originals, setOriginals] = React.useState<
    Record<string, { file: StoredFileRef; text: string | null }>
  >({});
  // A file read before the filer left, when Continue reopens the upload (BLK-10m).
  const [keptName, setKeptName] = React.useState("");
  const fileName = docs
    ? `${files.length} case document${files.length === 1 ? "" : "s"}`
    : (file?.name ?? keptName);
  const [book, setBook] = React.useState<Workbookish | null>(null);
  // Which step is on screen is in the address, so the sections rail can link to each; one
  // that needs a file read falls back to the file until there is one.
  const search = useSearchParams();
  const asked = search.get("step") as UploadStep | null;
  // Template or own file, chosen first; kept while the upload is open.
  const [format, setFormat] = React.useState<UploadFormat | null>(null);
  const step: UploadStep =
    asked === "format" || (!format && !book)
      ? "format"
      : book && asked && ["map", "values", "facts", "review"].includes(asked)
        ? asked
        : "file";
  const setStep = (s: UploadStep) => router.push(uploadHref(setupId, s, search.get("ai")));
  const [map, setMap] = React.useState<ColumnMap>({});
  const [counts, setCounts] = React.useState<InstanceCounts>({});
  // Fields the filer chose to fill in each case later, on Match columns.
  const [later, setLater] = React.useState<Set<string>>(() => new Set());
  // Match columns' case preview, opened from its page header.
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [values, setValues] = React.useState<ValueMap>({});
  const [template, setTemplate] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // The chosen spreadsheet, read on the spot; documents (AI) are read on Continue instead.
  const [checked, setChecked] = React.useState<Checked | null>(null);
  const check = checked && checked.file === file ? checked : null;
  const checking = React.useRef<File | null>(null);
  const pick = (picked: File[]) => {
    setFiles(picked);
    setError(null);
    setChecked(null);
    setBusy(false);
    const f = picked[0];
    checking.current = f ?? null;
    if (!f || picked.every((x) => DOC.test(x.name))) return;
    if (picked.length > 1) {
      setError("Upload one Excel file, or only Word files and PDFs.");
      return;
    }
    setBusy(true);
    readWorkbook(f)
      .catch(() => {
        throw new Error(
          `${f.name} couldn't be read. Save a copy as .xlsx without a password and upload that.`,
        );
      })
      .then((b) => {
        if (checking.current !== f) return;
        if (!b.cases.rows.length) throw new Error("No case rows were found in this file.");
        const named = b.cases.headers.filter((h) => h.trim());
        const foreign = named.filter((h) => !matchTemplateHeader(h)).length;
        setChecked({
          file: f,
          book: b,
          follows: followsTemplate(b.cases.headers),
          named: named.length,
          foreign,
          absent: foreign ? 0 : unmatchedRequired(b.cases.headers, autoMap(b.cases.headers)).length,
        });
      })
      .catch((e: Error) => {
        if (checking.current === f) setError(e.message || "This file could not be read.");
      })
      .finally(() => {
        if (checking.current === f) setBusy(false);
      });
  };

  // The file again for a created batch (BLK-40): Create replaces its drafts.
  const [againFor] = React.useState(() => uploadAgainFor(setupId));

  // Reopened from the batch list: start from what was kept, once (BLK-10m).
  const keeper = useSetupKeeper();
  const restored = React.useRef(false);
  React.useEffect(() => {
    const k = keeper.kept?.upload;
    if (restored.current || !k || book) return;
    restored.current = true;
    setFormat(k.format);
    setTemplate(k.template);
    setKeptName(k.fileName);
    setBook(k.book);
    setMap(k.map);
    setValues(k.values as ValueMap);
    setCounts(k.counts as InstanceCounts);
    setLater(new Set(k.later));
    setFactsChoice(k.factsChoice);
    setEveryCase(k.everyCase);
    setFactsPicks(k.factsPicks ?? NO_PICKS);
  }, [keeper.kept, book]);
  // Everything chosen on the file, kept as the filer goes, so leaving keeps it.
  const keep = keeper.report;
  React.useEffect(() => {
    if (!book || docs) return;
    keep({
      format,
      template,
      fileName,
      book,
      map,
      values: values as Record<string, Record<string, string>>,
      counts: counts as Record<string, number>,
      later: [...later],
      factsChoice,
      everyCase,
      factsPicks,
    });
  }, [
    keep,
    book,
    docs,
    format,
    template,
    fileName,
    map,
    values,
    counts,
    later,
    factsChoice,
    everyCase,
    factsPicks,
  ]);

  // A sample spreadsheet, fetched and chosen as if it had been dropped.
  const [sampling, setSampling] = React.useState<string | null>(null);
  // Check's table: which rows show, a search over them, and the page (v8).
  const chooseSample = async (key: string) => {
    setSampling(key);
    setError(null);
    try {
      const res = await fetch(`/samples/${key}`);
      if (!res.ok) throw new Error("The sample file could not be loaded.");
      const blob = await res.blob();
      pick([new File([blob], key, { type: blob.type })]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSampling(null);
    }
  };

  const headers = book?.cases.headers ?? [];
  const unknown = book ? unknownValues(book.cases, map, counts) : {};
  const unknownLists = Object.keys(unknown) as ListName[];
  // Required fields no column fills: every case arrives without them.
  const missing = book && !docs ? unmatchedRequired(book.cases.headers, map) : [];
  // Without these the file can't make cases at all: every one would need them typed by hand.
  const coreMissing = missing.filter((c) => CORE_COLUMNS.includes(c.key));
  // Rows that won't become cases (nothing identifies them, or they repeat one): left out
  // of this batch, and downloadable to fix. Everything else becomes a case.
  const cannot = React.useMemo<RowProblem[]>(
    () => (book && !docs ? rowsThatCannotBeCreated(book, map, values) : []),
    [book, docs, map, values],
  );
  const creating = book ? book.cases.rows.length - cannot.length : 0;

  const requestFor = () =>
    book
      ? makeRequest({
          book,
          setup,
          cannot,
          map,
          values,
          counts,
          fileName,
          factsHtml,
          factsId,
          everyCase: !!everyCase,
          picks: factsPicks,
          court,
        })
      : null;

  // Check judges each case as Case details will: built here as Create builds it.
  const blocked = coreMissing.length > 0;
  const preview = React.useMemo(
    () =>
      // Built on Facts too, so its preview shows a real case as Create will make it.
      (step === "review" || step === "facts") && book && !blocked && !docs
        ? makeRequest({
            book,
            setup,
            cannot,
            map,
            values,
            counts,
            fileName,
            factsHtml,
            factsId,
            everyCase: !!everyCase,
            picks: factsPicks,
            court,
          })
        : null,
    [
      step,
      book,
      blocked,
      docs,
      setup,
      cannot,
      map,
      values,
      counts,
      fileName,
      factsHtml,
      factsId,
      everyCase,
      factsPicks,
      court,
    ],
  );
  const checkCases = useCheckCases(preview?.request ?? null, preview?.parties ?? null);

  // Required fields Match columns still waits on (a column, or "fill in each case later").
  const mapLeft =
    book && !(template || docs)
      ? mappingLeft(book.cases.headers, map, counts, later, book.cases.rows)
      : 0;
  const mapLater =
    book && !(template || docs)
      ? mappingTally(book.cases.headers, map, counts, later, book.cases.rows).later
      : 0;
  // The path this upload takes. On the Excel file step, what the chosen file turned out to
  // be: the template on the own-layout path skips matching, while a stray file on the
  // template path waits for the filer (below). Otherwise what was read, else what was chosen.
  const ownPath =
    !docs &&
    (step === "file" && check
      ? format === "own" && !check.follows
      : book
        ? !template
        : format === "own");
  // Chose the template, chose another file: it waits for the filer, never switched unseen.
  const stray = step === "file" && !!check && format === "template" && !check.follows;
  // Chose their own layout, chose the template: good news, and the shorter path.
  const fits = step === "file" && !!check && format === "own" && check.follows;
  // The note on the file lands under the drop zone, below the fold on a laptop: bring it in.
  const notice = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const el = notice.current;
    if ((!stray && !fits) || !el) return;
    // Clear of the sticky footer, which is two rows tall on a phone.
    const footer = document.querySelector("footer")?.getBoundingClientRect().height ?? 0;
    el.style.scrollMarginBottom = `${footer + 16}px`;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
  }, [stray, fits, check]);
  // The stage rail lists the matching steps only where this path has them (FORMAT_STEPS).
  const report = useReportUploadState();
  const matchColumns = FORMAT_STEPS[ownPath ? "own" : "template"].includes("Match columns");
  // Values the committed file brings outside the lists add Match values to any path; a file
  // still on the Excel file step has not been matched yet, so it shows its path's own steps.
  // On the own path it stays listed until the columns are matched (the card promised six
  // steps); after that, only when the file's words need translating, so the rail never
  // offers an empty step.
  const matchValues =
    (FORMAT_STEPS[ownPath ? "own" : "template"].includes("Match values") &&
      (step === "file" || step === "map")) ||
    (!(step === "file" && check) && unknownLists.length > 0);
  React.useEffect(() => {
    report({ read: !!book, matchColumns, matchValues, documents: docs, format });
  }, [report, book, matchColumns, matchValues, docs, format]);

  /** The read file becomes the upload's, on the template's path or matched column by column. */
  const commit = (b: Workbookish, asTemplate: boolean) => {
    // A corrected file in the same layout keeps the columns already matched.
    const same = !!book && book.cases.headers.join("\u0001") === b.cases.headers.join("\u0001");
    setBook(b);
    const m = same ? map : autoMap(b.cases.headers);
    if (!same) {
      setMap(m);
      setCounts({});
    }
    setTemplate(asTemplate);
    // The path the file took is the format from here, as the rail already shows it.
    if (!docs) setFormat(asTemplate ? "template" : "own");
    const u = unknownValues(b.cases, m);
    setStep(asTemplate ? (Object.keys(u).length ? "values" : "facts") : "map");
  };

  /** Case documents (AI), read on Continue: each into the template's columns, nothing to match. */
  const read = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const b = await readDocuments();
      if (!b.cases.rows.length) throw new Error("No case rows were found in this file.");
      commit(b, true);
    } catch (e) {
      setError((e as Error).message || "This file could not be read.");
    } finally {
      setReading(null);
      setBusy(false);
    }
  };

  /** Each document read into one row, under the template's own headers. */
  const readDocuments = async (): Promise<Workbookish> => {
    type Read = CaseExtraction & {
      original: StoredFileRef;
      text: string | null;
    };
    setReading(files.map((f) => ({ name: f.name, state: "waiting" })));
    const mark = (i: number, row: Partial<ReadingRow>) =>
      setReading((rows) => (rows ? rows.map((r, k) => (k === i ? { ...r, ...row } : r)) : rows));
    // One document per request, a few at a time, so each shows as it is read. Each takes
    // a moment at least, so the reading can be followed.
    const read: Read[] = new Array(files.length);
    let next = 0;
    const worker = async () => {
      while (next < files.length) {
        const i = next++;
        mark(i, { state: "reading" });
        const form = new FormData();
        form.append("files", files[i]);
        form.append("ai", ai);
        const [res] = await Promise.all([
          bulkFetch("/api/bulk/extract", { method: "POST", body: form }),
          new Promise((r) => setTimeout(r, 700 + Math.random() * 600)),
        ]);
        const json = await res.json();
        if (!res.ok) {
          mark(i, { state: "failed" });
          throw new Error(json.error ?? "The documents could not be read.");
        }
        const x = (json.cases as Read[])[0];
        read[i] = x;
        const f = (k: string) => x.fields[k]?.value?.trim() ?? "";
        const amount = Number(f("Cheque amount").replace(/[^\d.]/g, ""));
        mark(i, {
          state: "done",
          found: [
            f("Accused name"),
            f("Cheque number") && `Cheque ${f("Cheque number")}`,
            amount ? money(amount) : "",
          ]
            .filter(Boolean)
            .join(" · "),
        });
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, files.length) }, worker));
    await new Promise((r) => setTimeout(r, 500));
    const values = read.map((x) =>
      Object.fromEntries(Object.entries(x.fields).map(([k, f]) => [k, f.value])),
    );
    // Each document is a row of its own, keyed as the row its case is made from ("R2").
    setOriginals(
      Object.fromEntries(read.map((x, i) => [`R${i + 2}`, { file: x.original, text: x.text }])),
    );
    const headers = [...new Set(values.flatMap((v) => Object.keys(v)))];
    return {
      cases: {
        name: "Cases",
        headers,
        rows: values.map((v) => headers.map((h) => v[h] ?? "")),
        discarded: 0,
        rowNumbers: values.map((_, i) => i + 2),
      },
    };
  };

  const create = async () => {
    // A kept upload comes back with its rows but not the file itself, which Create
    // doesn't need: only the per-case documents path reads the files again.
    if (!book || (docs && !file)) return;
    setBusy(true);
    setError(null);
    try {
      if (!setup) throw new Error("Set the complainants and advocates first.");
      const parties = partiesOf(setup);
      // Reachable from the stepper without passing the Advocate section's own hold.
      const noAdvocate = advocatesMissing(parties.advocates);
      if (noAdvocate) throw new Error(`${noAdvocate}, in Set up.`);
      const built = requestFor();
      if (!built) return;
      const { request } = built;
      // The batch kept for this upload becomes the batch: stop keeping it.
      keeper.stop();
      const replaceBatchId = againFor ?? undefined;
      const res = await bulkFetch("/api/bulk/batches", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          docs
            ? { request, fileName, from: "documents", originals, parties, setupId, replaceBatchId }
            : { request, fileName, parties, setupId, replaceBatchId },
        ),
      });
      const json = await res.json();
      if (!res.ok) throw new Error([json.error, ...(json.details ?? [])].join(" "));
      notify.success(
        againFor
          ? `${json.batchNumber} updated from the file`
          : `${json.batchNumber} created · ${request.cases.length} case${request.cases.length === 1 ? "" : "s"}`,
      );
      router.push(`/filings/bulk/${json.batchId}?tab=scrutiny`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  if (!ready) return null;

  const errorNotice = error ? <StatusLine tone="error">{error}</StatusLine> : null;
  const backFromFacts: UploadStep = unknownLists.length
    ? "values"
    : template || docs
      ? "file"
      : "map";

  if (step === "format")
    return (
      <>
        {/* The choice sits in the middle of the canvas, a little above centre, rather than
            hanging from the top with the lower half empty. PRD BLK-10: the batch comes from
            one Excel file, so the two cards are the whole choice (the Word/PDF-per-case
            entry is gone, owner 2026-11-10). */}
        <FilingMain width="wide">
          <FilingPageHeader
            title="How will you add the cases?"
            description="One case per row. One file makes one batch."
          />
          <FormatChoice
            onChoose={(f) => {
              if (f !== format) pick([]);
              setFormat(f);
              setStep("file");
            }}
          />
        </FilingMain>
        {/* The choice is the cards themselves, so the footer has only Back (round 3: a
            Continue that could never be pressed). */}
        <FilingFooter showSaveState={false} backHref={setupHref(setupId, "documents")} noContinue />
      </>
    );

  if (step === "file") {
    const template = format === "template";
    return (
      <>
        <FilingMain>
          <FilingPageHeader
            title={
              template
                ? "Upload the filled template"
                : ai === "on"
                  ? "Upload your Excel or case documents"
                  : "Upload your Excel"
            }
            description={
              template
                ? "Every row is checked as soon as the file is read."
                : fits
                  ? "Upload it as it is."
                  : "Upload it as it is. You'll match its columns next."
            }
          />
          {errorNotice}
          {reading ? (
            <ReadingCard rows={reading} />
          ) : (
            <Card variant="raised">
              <CardContent className="flex flex-col gap-6">
                {template ? (
                  <ol className="grid gap-6 sm:grid-cols-2">
                    <li className="flex flex-col gap-3">
                      <StepNumber n={1} />
                      <span className="text-body-compact font-medium">Download the template</span>
                      <span className="text-body-compact text-muted-foreground">
                        A column for every case detail, with an example row and the court&apos;s
                        lists built in.
                      </span>
                      <Button
                        variant="outline"
                        className="w-fit"
                        onClick={() => void downloadTemplate()}
                      >
                        <DownloadIcon data-icon="inline-start" aria-hidden />
                        Download template
                      </Button>
                    </li>
                    <li className="flex flex-col gap-3">
                      <StepNumber n={2} />
                      <span className="text-body-compact font-medium">
                        Fill one row per case, then upload it
                      </span>
                      <span className="text-body-compact text-muted-foreground">
                        Leave a cell blank if you don&apos;t have it yet. You can complete it in Fix
                        &amp; check.
                      </span>
                    </li>
                  </ol>
                ) : null}
                <Field className="gap-1.5">
                  <div className="flex items-center justify-between gap-3">
                    <FieldLabel htmlFor="sheet">
                      {template
                        ? "Filled template"
                        : ai === "on"
                          ? "Your Excel, or one document per case"
                          : "Your Excel file"}
                    </FieldLabel>
                    {/* Sandbox, the product's flask (as on e-filing's signing step): the demo
                        spreadsheets, used here in one move or downloaded to show the upload. */}
                    <DropdownMenu>
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Sandbox: sample files"
                                disabled={busy || sampling !== null}
                                className="relative text-muted-foreground after:absolute after:-inset-1"
                              >
                                {sampling ? <Spinner /> : <FlaskConicalIcon aria-hidden />}
                              </Button>
                            </DropdownMenuTrigger>
                          </TooltipTrigger>
                          <TooltipContent>Sandbox: sample files</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                      <DropdownMenuContent align="end" className="w-80">
                        <DropdownMenuLabel>Use a sample file</DropdownMenuLabel>
                        {SAMPLES.map((x) => (
                          <DropdownMenuItem
                            key={x.key}
                            // Chosen as if dropped: the same check as any file, never a silent switch.
                            onSelect={() => void chooseSample(x.key)}
                          >
                            <FileSpreadsheetIcon aria-hidden />
                            {x.label}
                          </DropdownMenuItem>
                        ))}
                        <DropdownMenuSeparator />
                        <DropdownMenuLabel>At scale · 300 cases</DropdownMenuLabel>
                        {SCALE_SAMPLES.map((x) => (
                          <DropdownMenuItem
                            key={x.key}
                            className="items-start"
                            onSelect={() => void chooseSample(x.key)}
                          >
                            <FileSpreadsheetIcon aria-hidden className="mt-0.5" />
                            <span className="flex min-w-0 flex-col">
                              <span>{x.label}</span>
                              <span className="text-body-compact text-muted-foreground">
                                {x.detail}
                              </span>
                            </span>
                          </DropdownMenuItem>
                        ))}
                        <DropdownMenuSeparator />
                        <DropdownMenuLabel>Download to upload yourself</DropdownMenuLabel>
                        {[...SAMPLES, ...SCALE_SAMPLES].map((x) => (
                          <DropdownMenuItem key={x.key} asChild>
                            <a href={`/samples/${x.key}`} download={x.key}>
                              <DownloadIcon aria-hidden />
                              {x.label}
                            </a>
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <FileDrop
                    id="sheet"
                    accept={ai === "on" && !template ? ".xlsx,.csv,.docx,.pdf,.txt" : ".xlsx,.csv"}
                    multiple={ai === "on" && !template}
                    files={files}
                    onFiles={pick}
                    prompt={
                      template
                        ? "Drag the filled template here"
                        : ai === "on"
                          ? "Drag your Excel file or case documents here"
                          : "Drag your Excel file here"
                    }
                    hint={
                      ai === "on" && !template
                        ? ".xlsx or .csv, or Word and PDF files"
                        : ".xlsx or .csv"
                    }
                  />
                </Field>
                <div ref={notice} className="empty:hidden">
                  {stray && check ? (
                    <StatusLine tone="warning" title="This file doesn't follow the template">
                      <div className="flex flex-col gap-3">
                        <span className="tabular-nums">
                          {check.foreign === check.named
                            ? `None of its ${check.named} columns are template columns`
                            : check.foreign
                              ? `${check.foreign} of its ${check.named} columns aren't template columns`
                              : `${check.absent} required column${check.absent === 1 ? " is" : "s are"} missing`}
                        </span>
                        <div className="flex flex-wrap gap-2">
                          <Button variant="outline" onClick={() => commit(check.book, false)}>
                            Match its columns
                          </Button>
                          <Button
                            variant="ghost"
                            onClick={() => document.getElementById("sheet")?.click()}
                          >
                            Choose another file
                          </Button>
                        </div>
                      </div>
                    </StatusLine>
                  ) : fits ? (
                    <StatusLine tone="success">This is the template — nothing to match</StatusLine>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          )}
          {stray || fits ? null : (
            <p className="flex flex-wrap items-center gap-x-1 text-body-compact text-muted-foreground">
              {template
                ? "Have a file from your own system instead?"
                : "The template is quicker and needs no matching."}
              <Button
                variant="link"
                className="px-0 underline"
                onClick={() => {
                  pick([]);
                  setFormat(template ? "own" : "template");
                }}
              >
                {template ? "Use your own Excel" : "Use the template instead"}
              </Button>
            </p>
          )}
        </FilingMain>
        <FilingFooter
          showSaveState={false}
          onBack={() => setStep("format")}
          onContinue={
            stray
              ? undefined
              : () => (docs ? void read() : check && commit(check.book, check.follows))
          }
          continueDisabled={busy || !(docs ? file : check)}
          continueBlocked={stray}
          continueHint={stray ? "Match its columns, or choose another file" : undefined}
          continueLabel={busy ? "Reading…" : ownPath ? "Match columns" : "Continue"}
        />
      </>
    );
  }

  if (step === "map" && book)
    return (
      <>
        <FilingMain width="wide">
          <FilingPageHeader
            title="Match columns"
            description={MAP_INTRO}
            actions={
              <Button type="button" variant="outline" onClick={() => setPreviewOpen(true)}>
                <EyeIcon aria-hidden />
                Preview a case
              </Button>
            }
          />
          {errorNotice}
          <ColumnMapping
            headers={headers}
            rows={book.cases.rows}
            map={map}
            onChange={setMap}
            counts={counts}
            onCounts={setCounts}
            later={later}
            onLater={setLater}
            fileName={fileName}
            rowLabel={(i) => `Row ${rowNumberOf(book.cases, i)}`}
            previewOpen={previewOpen}
            onPreviewOpen={setPreviewOpen}
          />
        </FilingMain>
        {/* Every required field is answered before going on: a column, or "Fill in each
            case later", which Case details then holds with its fix in place (v8). */}
        <FilingFooter
          showSaveState={false}
          onBack={() => setStep("file")}
          // The count is the way to what it counts, as the filing footer's missing fields are.
          status={
            mapLeft ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => focusNextToMatch()}
                className="-mr-2 h-10 px-2 text-body-compact font-normal text-foreground tabular-nums"
              >
                {mapLeft} to match
              </Button>
            ) : (
              <span className="text-body-compact text-muted-foreground tabular-nums">
                All answered
                {/* What "later" costs: that many entries in every case, not once. */}
                {mapLater && book
                  ? ` · ${mapLater} ${mapLater === 1 ? "field" : "fields"} to fill in each of ${book.cases.rows.length} cases`
                  : ""}
              </span>
            )
          }
          extra={
            mapLeft ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const next = leaveRestForLater(headers, map, counts, later);
                  setMap(next.map);
                  setLater(next.later);
                }}
              >
                Fill the rest in later
              </Button>
            ) : undefined
          }
          continueBlocked={mapLeft > 0}
          continueHint={
            mapLeft ? "Choose a column for each field, or fill the rest in later" : undefined
          }
          onContinue={mapLeft ? undefined : () => setStep(unknownLists.length ? "values" : "facts")}
        />
      </>
    );

  if (step === "values" && book)
    return (
      <>
        <FilingMain width="wide">
          <FilingPageHeader
            title={VALUES_TITLE}
            description={VALUES_INTRO}
            actions={
              <Button type="button" variant="outline" onClick={() => setPreviewOpen(true)}>
                <EyeIcon aria-hidden />
                Preview a case
              </Button>
            }
          />
          {errorNotice}
          <ValueMapping
            book={book}
            map={map}
            counts={counts}
            unknown={unknown}
            values={values}
            onChange={setValues}
            fileName={fileName}
            rowLabel={(i) => `Row ${rowNumberOf(book.cases, i)}`}
            previewOpen={previewOpen}
            onPreviewOpen={setPreviewOpen}
          />
        </FilingMain>
        <FilingFooter
          showSaveState={false}
          onBack={() => setStep(template ? "file" : "map")}
          status={
            <ValuesProgress
              book={book}
              map={map}
              counts={counts}
              unknown={unknown}
              values={values}
            />
          }
          // A word left unmatched does not hold the batch back: that field is left empty and
          // the case goes to Needs fixing on Case details (BLK-39a, BLK-34).
          onContinue={() => setStep("facts")}
        />
      </>
    );

  // The rows that become cases, and how many bring their own facts in the file.
  const createdRows = () => {
    if (!book) return [];
    const left = new Set(cannot.map((x) => x.index));
    return book.cases.rows
      .map((cells, i) => ({ cells, row: rowNumberOf(book.cases, i), i }))
      .filter((x) => !left.has(x.i));
  };
  const ownFacts = (rows: { cells: unknown[] }[]) =>
    typeof map.otherDetails === "number"
      ? rows.filter((x) => String(x.cells[map.otherDetails as number] ?? "").trim()).length
      : 0;

  // Facts of the case (PRY-1) is its own sub-step: a decision about the text every case
  // starts with, made once, before the cases are checked (owner, 2026-11-10).
  if (step === "facts" && book) {
    const rows = createdRows();
    const ownCount = ownFacts(rows);
    // Asked on Continue while cases still carry their own text and the batch text exists.
    const ownNow = checkCases?.filter((c) => c.source === "own") ?? [];
    const batchNow = checkCases?.filter((c) => c.source === "batch").length ?? 0;
    const hasText = !!factsHtml.replace(/<[^>]*>|&nbsp;/g, "").trim();
    return (
      <>
        <FilingMain>
          <FilingPageHeader
            title="Facts of the case"
            description="Optional. The facts each complaint states. Any case can change its own."
          />
          {errorNotice}
          <FactsCard
            formats={formats}
            templateId={factsId}
            html={factsHtml}
            onChange={(id, html) => setFactsChoice({ id, html })}
            own={ownCount}
            total={rows.length}
            cases={checkCases}
            picks={factsPicks}
            onPicks={setFactsPicks}
          />
        </FilingMain>
        <FilingFooter
          showSaveState={false}
          onBack={() => setStep(backFromFacts)}
          onContinue={() => (ownNow.length && hasText ? setAskFacts(true) : setStep("review"))}
          continueLabel="Continue"
        />
        <FactsQuestion
          open={askFacts}
          onOpenChange={setAskFacts}
          own={ownNow.length}
          batch={batchNow}
          onChoose={(useBatch) => {
            if (useBatch) setFactsPicks(pickBatch(factsPicks, ownNow));
            setAskFacts(false);
            setStep("review");
          }}
        />
      </>
    );
  }

  if (step === "review" && book) {
    const counted = checkCases ? checkCounts(checkCases) : null;
    return (
      <>
        <FilingMain width="wide">
          {/* The title is the sub-step's name; the counts are the subtitle's (audit rule 2). */}
          <FilingPageHeader
            title="Check"
            description={
              coreMissing.length
                ? undefined
                : counted
                  ? "Check what this file makes before creating the cases."
                  : `Reading ${fileName}…`
            }
          />
          {/* The file and what became of its rows (BLK-10, BLK-36), with who the cases are
              for, as facts rather than a subtitle (owner, 2026-11-17). */}
          {counted && !coreMissing.length ? (
            <BatchFacts
              label="About these cases"
              facts={[
                { label: "Complainant", value: withMore(setup.complainants.map(complainantName)) },
                { label: "Advocate", value: withMore(setup.advocates.map((a) => a.name)) },
                { label: docs ? "Documents" : "File", value: fileName || "—" },
                ...(docs
                  ? []
                  : [
                      {
                        label: "Rows",
                        value: book.cases.rows.length + (book.cases.discarded ?? 0),
                      },
                      ...(book.cases.discarded
                        ? [
                            {
                              label: "Set aside",
                              value: `${book.cases.discarded} template ${book.cases.discarded === 1 ? "row" : "rows"}`,
                            },
                          ]
                        : []),
                    ]),
                ...(cannot.length
                  ? [
                      {
                        label: "Left out",
                        value: `${cannot.length} ${cannot.length === 1 ? "row" : "rows"}`,
                      },
                    ]
                  : []),
                ...(checkCases?.length
                  ? [
                      {
                        label: "Cheques total",
                        value: money(checkCases.reduce((n, c) => n + c.amount, 0)),
                      },
                    ]
                  : []),
              ]}
            />
          ) : null}
          {errorNotice}
          {coreMissing.length ? (
            <StatusLine
              tone="error"
              still
              title="No cases can be created from this file yet"
              action={
                matchColumns ? (
                  <Button variant="outline" onClick={() => setStep("map")}>
                    Match columns
                  </Button>
                ) : null
              }
            >
              It has no column for{" "}
              {new Intl.ListFormat("en", { type: "disjunction" }).format(
                coreMissing.map((c) => c.header.toLowerCase()),
              )}
              , and every case needs {coreMissing.length === 1 ? "it" : "them"} from the file. Match{" "}
              {coreMissing.length === 1 ? "it" : "them"} on Match columns, or upload a file that has{" "}
              {coreMissing.length === 1 ? "it" : "them"}.
            </StatusLine>
          ) : missing.length ? (
            <StatusLine
              tone="warning"
              still
              title={`${missing.length} required field${missing.length === 1 ? " is" : "s are"} not in your file`}
            >
              Every case will arrive without{" "}
              {new Intl.ListFormat("en", { type: "conjunction" }).format(
                missing.map((c) => c.header.toLowerCase()),
              )}
              . Each case stays in draft until you enter {missing.length === 1 ? "it" : "them"} in
              Fix &amp; check.
            </StatusLine>
          ) : null}
          {/* The decision, first: what the file makes, judged as Case details will judge it
              (owner, 2026-11-10), never a second list of the cases (owner, 2026-11-12). */}
          {coreMissing.length || docs ? null : checkCases ? (
            <CheckCard
              cannot={cannot.length}
              total={checkCases.length}
              fix={checkCases.filter((c) => c.state === "fix").length}
              check={checkCases.filter((c) => c.state === "check").length}
              footer={
                withoutOwn(checkCases) ? (
                  <FactsLine
                    name={
                      factsHtml.replace(/<[^>]*>|&nbsp;/g, "").trim()
                        ? (formats.find((f) => f.id === factsId)?.name ?? "Your own text")
                        : null
                    }
                    cases={withoutOwn(checkCases)}
                    onEdit={() => setStep("facts")}
                  />
                ) : undefined
              }
            />
          ) : (
            <p role="status" className="text-body-compact text-muted-foreground">
              Checking each case…
            </p>
          )}
          {cannot.length && !coreMissing.length ? (
            <Card variant="raised">
              <CardHeader>
                <CardTitle className="text-body font-semibold">
                  {cannot.length === 1
                    ? "1 row can't be created"
                    : `${cannot.length} rows can't be created`}
                </CardTitle>
                <CardDescription>
                  {cannot.length === 1 ? "It's" : "They're"} left out of this batch. Fix{" "}
                  {cannot.length === 1 ? "it" : "them"} in the downloaded file and upload{" "}
                  {cannot.length === 1 ? "it" : "them"} as a new batch, or correct your file and
                  upload it again here.
                </CardDescription>
                <CardAction>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => downloadRows(book, cannot, fileName)}
                  >
                    <DownloadIcon data-icon="inline-start" aria-hidden />
                    Download these rows
                  </Button>
                </CardAction>
              </CardHeader>
              <CardContent>
                <ul className="flex flex-col">
                  {cannot.slice(0, 5).map((x) => (
                    <li
                      key={x.index}
                      className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-hairline py-3 last:border-b-0"
                    >
                      <span className="w-28 shrink-0 text-body-compact text-muted-foreground tabular-nums">
                        Excel row {x.row}
                      </span>
                      <span className="min-w-0 flex-1 text-body-compact">{x.who || "—"}</span>
                      <span className="inline-flex items-center gap-1.5 text-body-compact text-destructive-ink">
                        <CircleXIcon className="size-4 shrink-0" aria-hidden />
                        {x.why}
                      </span>
                    </li>
                  ))}
                </ul>
                {cannot.length > 5 ? (
                  <p className="pt-3 text-body-compact text-muted-foreground tabular-nums">
                    {cannot.length - 5} more in the download.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </FilingMain>
        {/* Two ways on, and only two: create the cases that can be, or correct the file
            and upload it again. Rows left out never join this batch later. */}
        <FilingFooter
          showSaveState={false}
          onBack={() => setStep("facts")}
          extra={
            cannot.length ? (
              <Button variant="outline" size="lg" disabled={busy} onClick={() => setStep("file")}>
                Upload a corrected file
              </Button>
            ) : null
          }
          onContinue={coreMissing.length ? undefined : () => void create()}
          continueDisabled={busy || creating === 0}
          continueBlocked={coreMissing.length > 0}
          continueHint={coreMissing.length ? "Match the missing columns first" : undefined}
          continueLabel={
            busy
              ? againFor
                ? "Replacing drafts…"
                : "Creating batch…"
              : coreMissing.length
                ? "Create cases"
                : againFor
                  ? `Replace the drafts with ${creating} case${creating === 1 ? "" : "s"}`
                  : `Create ${creating} case${creating === 1 ? "" : "s"}`
          }
        />
      </>
    );
  }

  return null;
}
