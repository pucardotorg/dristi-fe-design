"use client";

import * as React from "react";
import Link from "next/link";
import { PlugZapIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { isNotIntegratedError } from "@/lib/data/source";
import { notify } from "@/components/feedback";
import { answeredCorrections, buildCorrectionDefects } from "@/lib/filing/correction-draft";
import { parseFieldRef } from "@/lib/filing/correction-targets";
import {
  caseFilingErrorMessage,
  flushAllParties,
  isCaseSubmitted,
  replaceFlaggedDocument,
  saveCorrectionField,
  type PartyRole,
} from "@/lib/filing/correction-save";
import { getCaseFilingRepository } from "@/lib/filing/data";
import type { CorrectionDefect } from "@/lib/filing/data/repository";
import { jurisdictionDetails } from "@/lib/filing/details";
import { correctionDraftId } from "@/lib/filing/correction-draft";
import { ensureCorrectionDraft } from "@/lib/filing/ensure-correction-draft";
import { getFileBlob } from "@/lib/filing/files";
import { useProfile } from "@/lib/filing/profile";
import { intakeSlots } from "@/lib/filing/selectors";
import { FilingProvider } from "@/lib/filing/store";
import type { FilingDraft } from "@/lib/filing/types";
import type { Case, Defect, DefectTarget, Task } from "@/lib/tasks/types";
import { CorrectionScreen, type CorrectionBackend } from "@/components/scrutiny/correction-screen";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";

const RETURNED_TAB = "/filings?tab=returned";

type Loaded = {
  draftId: string;
  task: Task;
  kase: Case;
  /** Maps each defect's number back to its backend flag, for routing commits. */
  byN: Map<number, CorrectionDefect>;
  /** True when the registration send-back opens the entire filing for editing (mode="ALL"). */
  openAll: boolean;
  /** The judge's overall comment for a registration send-back, when present. */
  comment: string;
  /** Form keys of auto-marked chain dates the backend opened for editing (spec 0024 §3.3). */
  autoUnlocked: Set<string>;
};
type Status = "loading" | "ready" | "not-found" | "error" | "not-connected";

/**
 * A resolution as one string, to tell one already sent to the backend from a new one. The screen
 * commits as typing pauses and with every change still pending each time, so without it a change
 * would be sent again on each commit.
 */
function signatureOf(r: { how: string; value?: string; reason?: string }): string {
  return `${r.how}:${r.value ?? ""}:${r.reason ?? ""}`;
}

/** The draft with one party's saved body replaced — what a write to the case just left there. */
function withSavedBody(
  draft: FilingDraft,
  party: { role: PartyRole; row: number; savedBody: string },
): FilingDraft {
  const set = <T extends { savedBodies?: string[] }>(rows: T[]): T[] =>
    rows.map((row, i) => (i === party.row ? { ...row, savedBodies: [party.savedBody] } : row));
  if (party.role === "complainants") return { ...draft, complainants: set(draft.complainants) };
  if (party.role === "accused") return { ...draft, accused: set(draft.accused) };
  return { ...draft, witnesses: set(draft.witnesses) };
}

/**
 * Mount the correction screen against a real backend case — the "Returned from scrutiny"
 * route in api mode.
 *
 * It reads the corrections, hydrates a draft from the case, and hands the screen the
 * `task`/`kase`/defects it expects plus a `backend` that writes through: edits saved to the
 * case, keeps explained, and the resubmit. One screen, both modes — the `backend` prop is
 * the only thing that switches the write path from the sandbox tasks store.
 */
export function BackendCorrectionScreen({ caseId }: { caseId: string }) {
  const t = useTranslations();
  const { profile } = useProfile();
  const [status, setStatus] = React.useState<Status>("loading");
  const [loaded, setLoaded] = React.useState<Loaded | null>(null);
  const [settled, setSettled] = React.useState(false);

  /**
   * What has already been persisted, by defect number, as a signature of its resolution.
   * The screen's commit is debounced and fires with *every* still-pending change each time
   * (the record it compares against never updates here), so this skips re-saving a field
   * that has not changed since its last save. A ref, so it survives re-renders; cleared when
   * the case changes.
   */
  const committedRef = React.useRef(new Map<number, string>());
  /** The reason sent with each flag the filer kept as filed, by defect number (see `commit`). */
  const keptRef = React.useRef(new Map<number, string>());
  /**
   * Serialises all `commit` calls so `submit` can wait for the last one to finish before
   * calling `submitCorrections`. Without this, a debounced commit still running when the
   * user clicks Submit races against the final POST — and the backend may reject the submit
   * because the field has not arrived yet.
   */
  const commitQueueRef = React.useRef<Promise<void>>(Promise.resolve());
  React.useEffect(() => {
    committedRef.current = new Map();
    keptRef.current = new Map();
    commitQueueRef.current = Promise.resolve();
  }, [caseId]);

  /**
   * Show a correction in the form's own words, not the backend's. The field: LDN-6 reads "Date of
   * delivery", as the demand-notice form says it, rather than "Delivery of demand notice". The
   * place it sits: "Cheque 1", as the sandbox shows it, rather than the backend's section code
   * ("CHQ"). Anything else keeps what the backend sent.
   */
  const labels = React.useMemo(
    () => ({
      label: (target: DefectTarget): string | undefined => {
        if (target.kind !== "field") return undefined;
        if (target.step === "demand-notice" && target.field === "deliveryDate") {
          return t("demandNoticeSection_dateOfDelivery");
        }
        return undefined;
      },
      section: (target: DefectTarget): string | undefined => {
        if (target.kind !== "field") return undefined;
        const n = String((target.instance ?? 0) + 1);
        switch (target.step) {
          case "complainant":
            return t("correctionSection_complainantN", { n });
          case "accused":
            return t("correctionSection_accusedN", { n });
          case "witnesses":
            return t("correctionSection_witnessN", { n });
          case "advocate":
            return t("correctionSection_advocateN", { n });
          case "cheque":
            return t("correctionSection_chequeN", { n });
          case "demand-notice":
            return t("correctionSection_demandNoticeN", { n });
          case "jurisdiction":
            return t("correctionSection_jurisdiction");
          case "adr-prayer":
            return t("correctionSection_prayer");
          case "affidavit":
            return t("correctionSection_affidavit");
          default:
            return undefined;
        }
      },
    }),
    [t],
  );

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const corrections = await getCaseFilingRepository().getCorrections(caseId);
        if (cancelled) return;
        if (!corrections) {
          setStatus("not-found");
          return;
        }
        if (!corrections.open) setSettled(true);
        const draft = await ensureCorrectionDraft(caseId, profile ?? null, corrections);
        if (cancelled) return;
        const { defects, byN, autoUnlocked } = buildCorrectionDefects(corrections, draft, labels);
        // What the backend already holds as answered, so a reload neither reopens it nor sends
        // it again: a keep's reason (needed to send it again after a party write overwrites it)
        // and the value a corrected field stands at.
        const answered = answeredCorrections(defects, byN, draft);
        for (const [n, reason] of answered.keptReasons) keptRef.current.set(n, reason);
        for (const [n, value] of answered.correctedValues) {
          committedRef.current.set(n, signatureOf({ how: "edited", value }));
        }
        setLoaded({
          draftId: correctionDraftId(caseId),
          task: buildTask(caseId, defects),
          kase: buildCase(caseId, draft),
          byN,
          openAll: corrections.mode === "ALL",
          comment: corrections.comment,
          autoUnlocked,
        });
        setStatus("ready");
      } catch (error) {
        if (cancelled) return;
        setStatus(isNotIntegratedError(error) ? "not-connected" : "error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [caseId, profile, labels]);

  /**
   * The write path the screen uses in api mode: edits are saved to the case (the backend
   * records the correction from the change itself), keeps are explained, and submit sends
   * the corrections on to be signed again. Errors surface as a toast and leave the change
   * uncommitted, so the next commit retries it.
   */
  const backend = React.useMemo<CorrectionBackend | undefined>(() => {
    if (!loaded) return undefined;
    const repo = getCaseFilingRepository();
    const { byN } = loaded;
    const committed = committedRef.current;
    const kept = keptRef.current;
    const failed = (error: unknown) => {
      if (isCaseSubmitted(error)) {
        setSettled(true);
        return;
      }
      notify.error(t("returnedCorrection_couldNotSaveTheCorrection"), {
        description: caseFilingErrorMessage(error),
      });
    };
    const commitQueue = commitQueueRef;
    return {
      async commit(changes, draft, update) {
        const run = async () => {
          // Which parties this commit wrote (by the backend's record, `LIT[0]`, `ACC[1]`), and
          // the draft as the case now holds it, so a second edit to the same party in this pass
          // compares against the first's body.
          const written = new Set<string>();
          let working = draft;
          let evidenceDateSaved = false;

          // Reverts first. A change that had been saved as "edited" but is now undefined means
          // the advocate undid it; restore the return value on the backend before any new edits
          // in this pass overwrite the same party and before any keeps read the wrong value.
          for (const change of changes) {
            if (change.resolution !== undefined) continue;
            const prev = committed.get(change.n);
            if (!prev?.startsWith("edited:")) continue;
            const flag = byN.get(change.n);
            if (!flag) continue;
            try {
              await saveCorrectionField(repo, caseId, flag.ref, working, (party) => {
                written.add(`${party.section}[${party.record}]`);
                working = withSavedBody(working, party);
                update((d) => {
                  const row: { savedBodies?: string[] } | undefined = d[party.role][party.row];
                  if (row) row.savedBodies = [party.savedBody];
                });
              });
              committed.delete(change.n);
              if (flag.ref.startsWith("CHQ") || flag.ref.startsWith("LDN")) {
                evidenceDateSaved = true;
              }
            } catch (error) {
              failed(error);
            }
          }

          // Edits next. A party is written whole, and that write answers *every* open flag on
          // the party as corrected — a kept one too, since an explained flag still counts as
          // open to it — so a keep must come after, never before.
          for (const change of changes) {
            const flag = byN.get(change.n);
            const resolution = change.resolution;
            if (!flag || resolution?.how !== "edited") continue;
            const signature = signatureOf(resolution);
            if (committed.get(change.n) === signature) continue;
            try {
              const saved = await saveCorrectionField(repo, caseId, flag.ref, working, (party) => {
                written.add(`${party.section}[${party.record}]`);
                working = withSavedBody(working, party);
                update((d) => {
                  const row: { savedBodies?: string[] } | undefined = d[party.role][party.row];
                  if (row) row.savedBodies = [party.savedBody];
                });
              });
              if (saved) committed.set(change.n, signature);
              if (flag.ref.startsWith("CHQ") || flag.ref.startsWith("LDN")) {
                evidenceDateSaved = true;
              }
            } catch (error) {
              failed(error);
            }
          }

          // Then the documents. A flagged document is replaced on the case with the file the
          // filer chose for its slot; the backend records the re-upload against the flag. The
          // change is claimed before it is awaited, since the screen can commit again before the
          // upload has finished, and given back if it fails so the next commit tries again.
          for (const change of changes) {
            const flag = byN.get(change.n);
            const resolution = change.resolution;
            if (!flag || resolution?.how !== "replaced") continue;
            const signature = `replaced:${resolution.replacement?.id ?? ""}`;
            if (committed.get(change.n) === signature) continue;
            committed.set(change.n, signature);
            try {
              await replaceFlaggedDocument(
                repo,
                caseId,
                flag.ref,
                working,
                getFileBlob,
                (slotKey, replacement) =>
                  update((d) => {
                    const slot = intakeSlots(d.intake).find((s) => s.key === slotKey);
                    if (!slot) return;
                    // The document now there, so a further replacement names it; and what it
                    // answers, so the flag is still found and the file is not sent twice.
                    slot.caseDocumentId = replacement.caseDocumentId;
                    slot.correctionReplacement = {
                      flaggedDocumentId: replacement.flaggedDocumentId,
                      fileId: replacement.fileId,
                    };
                  }),
                flag.answerDocumentId,
              );
            } catch (error) {
              committed.delete(change.n);
              failed(error);
            }
          }

          // Evidence keeps: write the current draft value to the backend before explaining.
          // Party keeps don't need this — the whole-party write above covers every field on
          // that party. Evidence fields (LDN, CHQ) are written individually, so a previous
          // edit in this session may have dirtied the backend's value; we must restore it.
          // The draft already holds valueAtReturn for the kept field (correction-screen's keep
          // action writes it via writeTarget), so reading `working` gives the correct value.
          // We skip this if the flag was already committed at the same resolution signature,
          // relying on the same gate as the keeps loop below.
          for (const change of changes) {
            const flag = byN.get(change.n);
            const resolution = change.resolution;
            if (!flag || resolution?.how !== "kept") continue;
            const ref = parseFieldRef(flag.ref);
            if (!ref) continue;
            const prefix = ref.fieldId.split("-")[0];
            if (prefix === "LIT" || prefix === "ACC" || prefix === "WIT") continue;
            const signature = signatureOf(resolution);
            if (committed.get(change.n) === signature) continue;
            try {
              await saveCorrectionField(repo, caseId, flag.ref, working);
              if (prefix === "CHQ" || prefix === "LDN") evidenceDateSaved = true;
            } catch (error) {
              failed(error);
            }
          }

          // Evidence dates changed → re-save jurisdiction so cause_of_action_date stays in
          // sync (E07005).
          if (evidenceDateSaved) {
            const body = jurisdictionDetails(working);
            if (body) {
              try {
                await repo.saveDetails(caseId, "jurisdiction_limitation", body);
              } catch (error) {
                failed(error);
              }
            }
          }

          // Then the keeps. A change with no backend flag (a form-only target) or none at all
          // (reverted) has nothing to persist.
          const explained = new Set<number>();
          for (const change of changes) {
            const flag = byN.get(change.n);
            const resolution = change.resolution;
            if (!flag || resolution?.how !== "kept") continue;
            const signature = signatureOf(resolution);
            if (committed.get(change.n) === signature) continue;
            try {
              await repo.explainFlag(caseId, flag.id, resolution.reason ?? "");
              committed.set(change.n, signature);
              kept.set(change.n, resolution.reason ?? "");
              explained.add(change.n);
            } catch (error) {
              failed(error);
            }
          }

          // A party written above has just answered the flags the filer kept earlier on it as
          // corrected; send each explanation again so it stands.
          for (const [n, reason] of kept) {
            if (explained.has(n)) continue;
            const flag = byN.get(n);
            const parsed = flag ? parseFieldRef(flag.ref) : null;
            if (!flag || !parsed) continue;
            if (!written.has(`${parsed.fieldId.split("-")[0]}[${parsed.instance}]`)) continue;
            try {
              await repo.explainFlag(caseId, flag.id, reason);
            } catch (error) {
              failed(error);
            }
          }
        };
        // Serialise through the queue so submit() can safely await all in-flight commits.
        commitQueue.current = commitQueue.current.then(run, run);
        await commitQueue.current;
      },
      async submit(latestPending, draft, update) {
        // Wait for any in-flight commit to finish before the final POST.
        await commitQueue.current.catch(() => {});

        // mode=ALL (registration send-back): no per-field flags, so commit() was never
        // called. Flush every party and document slot from the draft before submitting.
        if (loaded.openAll) {
          try {
            await flushAllParties(repo, caseId, draft, (party) => {
              update((d) => {
                const row: { savedBodies?: string[] } | undefined = d[party.role][party.row];
                if (row) row.savedBodies = [party.savedBody];
              });
            });
          } catch (error) {
            failed(error);
            throw error;
          }
          for (const slot of intakeSlots(draft.intake)) {
            if (!slot.file || !slot.caseDocumentId) continue;
            try {
              await replaceFlaggedDocument(
                repo,
                caseId,
                slot.caseDocumentId,
                draft,
                getFileBlob,
                (slotKey, replacement) =>
                  update((d) => {
                    const s = intakeSlots(d.intake).find((s) => s.key === slotKey);
                    if (!s) return;
                    s.caseDocumentId = replacement.caseDocumentId;
                    s.correctionReplacement = {
                      flaggedDocumentId: replacement.flaggedDocumentId,
                      fileId: replacement.fileId,
                    };
                  }),
              );
            } catch (error) {
              failed(error);
              throw error;
            }
          }
        } else if (latestPending.length > 0) {
          // Any change that queued after the last debounce fired (e.g. the user clicked
          // Submit immediately after the last keep) is flushed here.
          await this.commit(latestPending, draft, update);
          await commitQueue.current.catch(() => {});
        }

        try {
          await repo.submitCorrections(caseId);
        } catch (error) {
          // The backend's own reason — e.g. E07005 (dates inconsistent) or E09022 (a flag is
          // still unanswered) — so the filer knows what to fix, not just "couldn't submit".
          notify.error(t("returnedCorrection_couldNotSubmitTheCorrections"), {
            description: caseFilingErrorMessage(error),
          });
          throw error;
        }
      },
    };
  }, [loaded, caseId, t]);

  if (status !== "ready" || !loaded) {
    // "ready" without data cannot happen; treat it as still loading.
    const messageStatus = status === "ready" ? "loading" : status;
    return (
      <main className="mx-auto w-full max-w-2xl px-6 py-16">
        <Message status={messageStatus} />
      </main>
    );
  }

  return (
    <FilingProvider
      draftId={loaded.draftId}
      fallback={
        <main className="mx-auto w-full max-w-2xl px-6 py-16">
          <Message status="loading" />
        </main>
      }
      notFound={
        <main className="mx-auto w-full max-w-2xl px-6 py-16">
          <Message status="error" />
        </main>
      }
    >
      <CorrectionScreen
        task={loaded.task}
        kase={loaded.kase}
        backend={backend}
        openAll={loaded.openAll}
        comment={loaded.comment}
        settled={settled}
        autoUnlocked={loaded.autoUnlocked}
      />
    </FilingProvider>
  );
}

/** A `returned` task that carries the backend defects, for the screen to render. */
function buildTask(caseId: string, defects: Defect[]): Task {
  const now = new Date().toISOString();
  return {
    id: caseId,
    caseId,
    kind: "returned",
    title: "Fix the returned filing",
    why: { event: "Scrutiny returned the filing for correction", at: now },
    whatToDo: "Correct the flagged items and resubmit.",
    dueKind: "none",
    isBlocking: false,
    createdAt: now,
    systemObservable: false,
    status: "open",
    history: [],
    returned: { by: "scrutiny", at: now, defects },
    draftId: correctionDraftId(caseId),
  };
}

/** The case the screen's header reads, from the hydrated draft's parties. */
function buildCase(caseId: string, draft: FilingDraft): Case {
  const complainant = draft.complainants[0]?.name?.trim();
  const accused = draft.accused[0]?.name?.trim();
  const parties = complainant && accused ? `${complainant} v. ${accused}` : complainant || "—";
  return {
    id: caseId,
    stNumber: "",
    cnr: "",
    parties,
    court: "",
    stage: "Returned from scrutiny",
    signatories: [],
    advocates: [],
  };
}

function Message({ status }: { status: Exclude<Status, "ready"> }) {
  const t = useTranslations();
  if (status === "loading") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-center justify-center gap-3 py-12 text-body text-muted-foreground"
      >
        <Spinner />
        {t("returnedCorrection_loadingTheFlaggedItems")}
      </div>
    );
  }
  const notConnected = status === "not-connected";
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          {notConnected ? <PlugZapIcon aria-hidden /> : <TriangleAlertIcon aria-hidden />}
        </EmptyMedia>
        <EmptyTitle className="text-title-s font-semibold">
          {status === "not-found"
            ? t("returnedCorrection_filingNotFound")
            : notConnected
              ? t("returnedCorrection_notConnectedYet")
              : t("returnedCorrection_couldNotLoadTheItems")}
        </EmptyTitle>
        <EmptyDescription className="text-body">
          {status === "not-found"
            ? t("returnedCorrection_thatReturnedFilingCouldNot")
            : notConnected
              ? t("returnedCorrection_theCorrectionsAreNotConnected")
              : t("returnedCorrection_somethingWentWrongTryAgain")}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button asChild variant="outline">
          <Link href={RETURNED_TAB}>{t("returnedCorrection_backToReturnedFilings")}</Link>
        </Button>
      </EmptyContent>
    </Empty>
  );
}
