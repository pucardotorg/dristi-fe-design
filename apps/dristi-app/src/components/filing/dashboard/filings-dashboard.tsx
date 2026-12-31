"use client";

import * as React from "react";
import { UnplugIcon } from "lucide-react";

import { StatusLine } from "@/components/feedback";

import { Button } from "@/components/ui/button";
import {
  browserDraftRows,
  caseDraftRows,
  pendingRows,
  registeredSummaryRows,
  returnedFilingRows,
  sandboxCaseRows,
  scrutinySummaryRows,
  type QueueRow,
  type QueueTab,
} from "@/lib/filing/queue";
import { firstNameOf, useProfile } from "@/lib/filing/profile";
import { useMounted } from "@/lib/filing/store";
import {
  DRAFTING,
  REGISTERED_STATUSES,
  SCRUTINY_STATUSES,
  SIGNING_AND_PAYING,
  useCaseList,
} from "@/lib/filing/use-case-list";
import { useDrafts } from "@/lib/filing/use-drafts";
import { useReturnedFilings } from "@/lib/filing/use-returned-filings";
import { ConfirmDialog } from "@/components/filing/confirm-dialog";

import { BatchFilingDialog } from "./batch-filing-dialog";
import { BulkImportCard, type BulkBatch } from "./bulk-import-card";
import { FilingsQueue, type QueueData } from "./filings-queue";
import { StartFilingCard } from "./start-filing-card";
import { PAGE_GROUND, PAGE_GUTTER, PAGE_SUBTITLE, PAGE_TITLE } from "@/components/shell/page-frame";
import { cn } from "@/lib/utils";
import { useCourt } from "@/components/court/court-provider";
import { useFlag } from "@/components/flags/flags-provider";
import { bulkFetch, type BatchSummary } from "@/components/bulk/api";
import { toLongDate } from "@/lib/filing/format";
import { useTranslations } from "next-intl";
import { batchRows } from "@/lib/bulk/queue-rows";

/**
 * The most recent bulk batch, read from the batch store (`/api/bulk/batches`) — a client's
 * API push or an Excel upload. Bulk filing is built (docs/design/features/bulk-filing.md).
 * Reads nothing while bulk filing is off (`FF_BULK_EFILING`).
 */
function useLatestBatch(enabled: boolean): {
  batch: BulkBatch | null;
  needAction: number;
  all: BatchSummary[];
} {
  const t = useTranslations();
  const [batch, setBatch] = React.useState<BulkBatch | null>(null);
  // Every batch, for Your filings' one row per batch (Tej, 2026-11-16).
  const [all, setAll] = React.useState<BatchSummary[]>([]);
  // Open batches with any case not yet filed: something in them is waiting on the filer.
  const [needAction, setNeedAction] = React.useState(0);
  React.useEffect(() => {
    if (!enabled) return;
    bulkFetch("/api/bulk/batches", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((list: BatchSummary[]) => {
        setAll(list);
        setNeedAction(list.filter((x) => !x.clubbedInto && x.counts.filed < x.total).length);
        const b = list.find((x) => !x.clubbedInto);
        if (!b) return;
        setBatch({
          id: b.id,
          client: b.client,
          what: `${b.total} × cheque bounce (S-138, NI Act)`,
          receivedOn: toLongDate(b.createdAt.slice(0, 10)),
          via:
            b.source.kind === "api"
              ? `${b.source.system} API`
              : b.source.kind === "excel"
                ? t("filingsDashboard_excelUpload")
                : b.source.kind === "documents"
                  ? "case documents"
                  : "clubbing",
          cases: b.total,
          counts: b.states,
        });
      })
      .catch(() => undefined);
  }, [t, enabled]);
  return { batch, needAction, all: enabled ? all : [] };
}

/**
 * File a case — the entry to e-filing and the state of everything already filed.
 *
 * Two decisions shape this screen. The entry points sit above the fold and are the only
 * place a new filing starts; below them, one work queue answers "where has everything I
 * filed got to", with the status carried by the tab rather than repeated on every row.
 * Nothing here holds its own data: drafts come from the filing store, returned-from-scrutiny
 * filings from the filing repository, and scrutiny/registered rows from the cases fixtures.
 */
export function FilingsDashboard() {
  const t = useTranslations();
  // What a pending payment costs follows the selected state's schedule (Settings).
  const courtFees = useCourt().profile.fees;
  const bulkFiling = useFlag("FF_BULK_EFILING");
  // With bulk filing off, no batch is read and none joins the queue below.
  const { batch: latestBatch, needAction, all: batches } = useLatestBatch(bulkFiling);
  const mounted = useMounted();
  const { profile } = useProfile();
  // Drafts, signing and payment come from every case the person is on the complainant's
  // side of, so a co-complainant, a PoA holder or an advocate sees the filing too, from its
  // first draft. This browser's drafts fill in what the backend does not list (a draft
  // signed on paper is still a draft to it), and everything while that list can't be read.
  const { ready, error, notConnected, readAt, drafts, discard, reload } = useDrafts();
  // The "Returned from scrutiny" tab, from the filing repository (not the tasks store).
  const { returnedFilings, status: returnedStatus, reload: reloadReturned } = useReturnedFilings();
  // "involved": every case the person is on the complainant's side of, not only the ones
  // they started, so a co-complainant or PoA holder sees it at every stage.
  const { state: caseList, reload: reloadCases } = useCaseList(DRAFTING, "involved");
  const { state: involved, reload: reloadInvolved } = useCaseList(SIGNING_AND_PAYING, "involved");
  const { state: scrutinyCaseList } = useCaseList(SCRUTINY_STATUSES, "involved");
  const { state: registeredCaseList } = useCaseList(REGISTERED_STATUSES, "involved");
  // The drafts awaiting a discard confirmation — one from a row's bin, several from
  // the selection. Empty means the dialog is closed.
  const [confirmIds, setConfirmIds] = React.useState<string[]>([]);
  // The rows a bulk sign or bulk pay is about to act on — from the tab's own selection,
  // never restated. Empty (null) means the dialog is closed.
  const [batch, setBatch] = React.useState<{ kind: "sign" | "pay"; rows: QueueRow[] } | null>(null);

  const showData =
    mounted && ready && caseList.status !== "loading" && involved.status !== "loading";
  const firstName = firstNameOf(profile?.name ?? "");
  const today = new Date(readAt).toISOString().slice(0, 10);

  const data = React.useMemo<QueueData>(() => {
    const cases = caseList.status === "ready" ? caseList.cases : [];
    const listed = involved.status === "ready" ? involved.cases : null;
    const { pendingSignature, pendingPayment } = pendingRows({
      listed,
      drafting: cases,
      drafts,
      profile,
      schedule: courtFees,
    });
    // A draft signed on paper is still a draft to the backend; it belongs on the tab that
    // shows its signing, not twice.
    const later = new Set([...pendingSignature, ...pendingPayment].map((row) => row.id));
    const scrutinyCases = scrutinyCaseList.status === "ready" ? scrutinyCaseList.cases : [];
    const registeredCases = registeredCaseList.status === "ready" ? registeredCaseList.cases : [];
    // Bulk batches sit with the single filings, one row each, on the tabs where they
    // have cases (Tej, 2026-11-16).
    const bulk = batchRows(batches);
    const drafting = cases.filter((c) => !later.has(c.id));
    const shown = new Set([...later, ...drafting.map((c) => c.id)]);
    const samples = sandboxCaseRows(today);
    return {
      drafts: [
        ...caseDraftRows(drafting, today),
        ...browserDraftRows(drafts, shown),
        ...(bulk.drafts ?? []),
      ],
      pendingSignature: [...pendingSignature, ...(bulk.pendingSignature ?? [])],
      pendingPayment: [...pendingPayment, ...(bulk.pendingPayment ?? [])],
      scrutiny: [...scrutinySummaryRows(scrutinyCases, today), ...samples.scrutiny],
      returned: returnedFilingRows(returnedFilings),
      registered: [...registeredSummaryRows(registeredCases), ...samples.registered],
    };
  }, [
    drafts,
    caseList,
    involved,
    scrutinyCaseList,
    registeredCaseList,
    profile,
    courtFees,
    returnedFilings,
    today,
    batches,
  ]);

  return (
    <div className={cn("flex w-full flex-1 flex-col gap-6", PAGE_GROUND, PAGE_GUTTER)}>
      <header className="flex flex-col gap-1">
        <h1 className={cn(PAGE_TITLE, "text-foreground")}>
          {firstName
            ? t("filingsDashboard_fileACaseFirstName", { firstName })
            : t("filingsDashboard_fileACase")}
        </h1>
        <p className={PAGE_SUBTITLE}>{t("filingsDashboard_startANewFilingImportMany")}</p>
      </header>

      {/* Not connected is a known state, not a failure: neutral (AGENTS.md, Data). Both
          lists come from the one method, so it is said once. */}
      {caseList.status === "not-connected" || involved.status === "not-connected" ? (
        <StatusLine tone="neutral" icon={UnplugIcon}>
          {t("useDrafts_draftsArentConnectedYet")}
        </StatusLine>
      ) : caseList.status === "failed" ? (
        <StatusLine
          tone="error"
          action={
            <Button variant="outline" size="sm" onClick={reloadCases}>
              {t("filingsDashboard_tryAgain")}
            </Button>
          }
        >
          {t("filingsDashboard_weCouldntReadYourDrafts")}
        </StatusLine>
      ) : involved.status === "failed" ? (
        <StatusLine
          tone="error"
          action={
            <Button variant="outline" size="sm" onClick={reloadInvolved}>
              {t("filingsDashboard_tryAgain")}
            </Button>
          }
        >
          {t("filingsDashboard_weCouldntReadSigningAndPayment")}
        </StatusLine>
      ) : null}
      {error ? (
        notConnected ? (
          <StatusLine tone="neutral" icon={UnplugIcon}>
            {error}
          </StatusLine>
        ) : (
          <StatusLine tone="error">{error}</StatusLine>
        )
      ) : null}
      {returnedStatus === "not-connected" ? (
        <StatusLine tone="neutral" icon={UnplugIcon}>
          {t("filingsDashboard_returnedFilingsArentConnectedYet")}
        </StatusLine>
      ) : returnedStatus === "error" ? (
        <StatusLine
          tone="error"
          action={
            <Button variant="outline" size="sm" onClick={reloadReturned}>
              {t("filingsDashboard_tryAgain")}
            </Button>
          }
        >
          {t("filingsDashboard_weCouldntReadYourReturnedFilings")}
        </StatusLine>
      ) : null}

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
        <StartFilingCard />
        {bulkFiling ? <BulkImportCard batch={latestBatch} needAction={needAction} /> : null}
      </div>

      {/* Gated on the drafts read only. Cases are a static import and the returned-filings
          hook fills the "returned" tab whenever it finishes; waiting for all three would
          blank the whole table because one tab is not ready yet. */}
      <FilingsQueue
        data={data}
        ready={showData}
        onDiscard={setConfirmIds}
        onBulk={(kind, rows) => setBatch({ kind, rows })}
      />

      <ConfirmDialog
        note={t("filingsDashboard_thisCannotBeUndone")}
        open={confirmIds.length > 0}
        onOpenChange={(open) => {
          if (!open) setConfirmIds([]);
        }}
        title={
          confirmIds.length === 1
            ? t("filingsDashboard_discardThisDraft")
            : t("filingsDashboard_discardTheseLengthDrafts", { length: String(confirmIds.length) })
        }
        description={
          confirmIds.length === 1
            ? t("filingsDashboard_everythingEnteredAndUploadedForThis")
            : t("filingsDashboard_everythingEnteredAndUploadedForThese", {
                length: String(confirmIds.length),
              })
        }
        confirmLabel={
          confirmIds.length === 1
            ? t("filingsDashboard_discardDraft")
            : t("filingsDashboard_discardLengthDrafts", { length: String(confirmIds.length) })
        }
        onConfirm={() => {
          for (const id of confirmIds) void discard(id);
          setConfirmIds([]);
        }}
      />

      <BatchFilingDialog
        kind={batch?.kind ?? null}
        rows={batch?.rows ?? []}
        profile={profile}
        open={!!batch}
        onOpenChange={(open) => {
          if (!open) setBatch(null);
        }}
        onFinished={() => {
          setBatch(null);
          reload();
          reloadCases();
          reloadInvolved();
        }}
      />
    </div>
  );
}

export type { QueueTab };
