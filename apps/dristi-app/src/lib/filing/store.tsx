"use client";

/**
 * Draft store for the e-filing flow.
 *
 * One provider per draft (mounted by the `/filings/[draftId]` layout). It loads the draft
 * from the repository, holds it in React state, and writes every committed change back
 * (debounced) — "Saving…" / "Saved" / "Couldn't save" reflect the real write. Screens
 * mutate the draft through `update((d) => { … })`; the store clones first, so state stays
 * immutable and every change re-renders subscribers.
 */

import * as React from "react";
import { usePathname } from "next/navigation";

import { buildDocumentGroups, syncIntakeCounts } from "./blank";
import { deleteDraftWithFiles, getRepository, setActiveRepository } from "./data";
import type { FilingRepository } from "./data";
import { alreadyOpened, openedStep } from "./draft-progress";
import { draftFromCase } from "./open-from-case";
import { saveProgress, useSavedProgress } from "./saved-progress";
import { FILING_STEPS, stepFromPathname, stepHref } from "./steps";
import type { FilingDraft, StepId } from "./types";
import { useCourt } from "@/components/court/court-provider";
import { localizeDeep } from "@/lib/court/localize";

export type SaveState = "saving" | "saved" | "error";

type FilingContextValue = {
  draft: FilingDraft;
  saveState: SaveState;
  /**
   * Mutate a clone of the draft; the store commits and persists it. Still works once the
   * filing has closed, for a backend save that finishes after the person left: the change
   * is then written straight to the repository.
   */
  update: (recipe: (draft: FilingDraft) => void) => void;
  /** The newest draft, including changes not rendered yet and after the filing closed. */
  latest: () => FilingDraft;
  /** Route to a step of this draft. */
  hrefFor: (step: StepId) => string;
  /** The steps this draft is walked through: every one, unless its host leaves some out. */
  steps: StepId[];
  /** Persist immediately (used before navigating away from a critical action). */
  flush: () => Promise<void>;
  /** Delete this draft and its files. The caller navigates afterwards. */
  discard: () => Promise<void>;
};

const FilingContext = React.createContext<FilingContextValue | null>(null);

const subscribeNoop = () => () => {};

/**
 * `true` once mounted on the client, `false` during SSR and the hydration pass — so a
 * component can render a server-safe fallback until browser-only state is available.
 */
export function useMounted(): boolean {
  return React.useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
}

const SAVE_DEBOUNCE_MS = 300;

type LoadState =
  { status: "loading" } | { status: "missing" } | { status: "ready"; draft: FilingDraft };

const ALL_STEPS: StepId[] = FILING_STEPS.map((s) => s.id);

export function FilingProvider({
  draftId,
  children,
  fallback = null,
  notFound = null,
  repository,
  hrefFor: hrefOverride,
  steps = ALL_STEPS,
}: {
  draftId: string;
  children: React.ReactNode;
  /**
   * Where this draft is read from and written to, when not the browser's own store: a
   * bulk case is held on the server. Uploads and file reads made while it is open go
   * there too (`setActiveRepository`).
   */
  repository?: FilingRepository;
  /** Routes for a draft that lives somewhere other than `/filings/<id>`. */
  hrefFor?: (step: StepId) => string;
  /** Steps to show, when the host does some of them elsewhere (bulk signs and pays once). */
  steps?: StepId[];
  /** Rendered while the draft is being read. */
  fallback?: React.ReactNode;
  /** Rendered when no draft has this id (deleted, or a stale link). */
  notFound?: React.ReactNode;
}) {
  // Loaded state is keyed by draft id, so switching drafts reads as "loading" without a
  // synchronous reset in the effect.
  const [loaded, setLoaded] = React.useState<{ id: string; result: LoadState } | null>(null);
  const state = React.useMemo<LoadState>(
    () => (loaded && loaded.id === draftId ? loaded.result : { status: "loading" }),
    [loaded, draftId],
  );
  const setState = React.useCallback(
    (updater: LoadState | ((prev: LoadState) => LoadState)) =>
      setLoaded((prev) => {
        const prevResult: LoadState =
          prev && prev.id === draftId ? prev.result : { status: "loading" };
        const next = typeof updater === "function" ? updater(prevResult) : updater;
        return { id: draftId, result: next };
      }),
    [draftId],
  );
  const [saveState, setSaveState] = React.useState<SaveState>("saved");
  const pathname = usePathname();
  const { court } = useCourt();
  const repo = React.useCallback(() => repository ?? getRepository(), [repository]);

  // Children's effects run before this provider's, so the override is set while rendering
  // (idempotent) rather than in an effect, and removed when the provider goes.
  if (repository) setActiveRepository(repository);
  React.useEffect(() => {
    if (!repository) return;
    setActiveRepository(repository);
    return () => setActiveRepository(null);
  }, [repository]);

  // Latest draft for the debounced writer / flush, without re-binding callbacks.
  const draftRef = React.useRef<FilingDraft | null>(null);
  const dirtyRef = React.useRef(false);
  const timerRef = React.useRef<number | null>(null);

  // Load.
  React.useEffect(() => {
    let cancelled = false;
    repo()
      .getDraft(draftId)
      // No copy in this browser: a case from the backend list opens from the case. A host
      // with its own repository (bulk) holds every draft it opens.
      .then((d) => d ?? (repository ? null : draftFromCase(draftId)))
      .then((d) => {
        if (cancelled) return;
        if (d) {
          // Sample and prefilled drafts are written in Kerala's terms; a draft opens in
          // the selected court's (`CourtSwitch`). Nothing is written back until the
          // filer edits, so the stored draft is unchanged by opening it.
          const voiced = localizeDeep(d, court);
          draftRef.current = voiced;
          setState({ status: "ready", draft: voiced });
        } else {
          setState({ status: "missing" });
        }
      })
      .catch(() => {
        if (!cancelled) setState({ status: "missing" });
      });
    return () => {
      cancelled = true;
    };
  }, [draftId, setState, court, repo, repository]);

  const write = React.useCallback(async () => {
    const d = draftRef.current;
    if (!d || !dirtyRef.current) return;
    dirtyRef.current = false;
    try {
      await repo().putDraft(d);
      // A newer change may have arrived while writing.
      setSaveState(dirtyRef.current ? "saving" : "saved");
    } catch {
      dirtyRef.current = true;
      setSaveState("error");
    }
  }, [repo]);

  const schedule = React.useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void write();
    }, SAVE_DEBOUNCE_MS);
  }, [write]);

  const flush = React.useCallback(async () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    await write();
  }, [write]);

  // Write pending changes when the tab is hidden or unloads.
  React.useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      void flush();
    };
  }, [flush]);

  const mountedRef = React.useRef(false);
  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const commit = React.useCallback(
    (recipe: (d: FilingDraft) => void) => {
      if (!mountedRef.current) {
        // Closed: nothing renders it any more, but the next visit reads it back.
        const d = draftRef.current;
        if (!d) return;
        const next = structuredClone(d);
        recipe(next);
        next.documents = buildDocumentGroups(next);
        next.updatedAt = new Date().toISOString();
        draftRef.current = next;
        getRepository()
          .putDraft(next)
          .catch((error) => console.warn("[filing] couldn't save the draft after closing", error));
        return;
      }
      setState((prev: LoadState) => {
        if (prev.status !== "ready") return prev;
        const next = structuredClone(prev.draft);
        recipe(next);
        // The list of documents mirrors the case (cheques, notices, parties, intake) — keep
        // the upload groups as many as the form's cheques and notices, then rebuild it.
        syncIntakeCounts(next);
        next.documents = buildDocumentGroups(next);
        next.updatedAt = new Date().toISOString();
        draftRef.current = next;
        dirtyRef.current = true;
        return { status: "ready", draft: next };
      });
      setSaveState("saving");
      schedule();
    },
    [schedule, setState],
  );

  // Remember where the person is, so "Continue draft" resumes here, and that they have
  // opened this section — which is what lets it count towards progress. That is this
  // browser's progress, not the draft: opening a step does not save the draft.
  const step = stepFromPathname(pathname);
  const ready = state.status === "ready";
  const progress = useSavedProgress(draftId, ready ? state.draft : null);
  React.useEffect(() => {
    if (!ready || !step || alreadyOpened(progress, step)) return;
    saveProgress(draftId, openedStep(progress, step));
  }, [ready, step, progress, draftId]);

  const hrefFor = React.useCallback(
    (s: StepId) => (hrefOverride ? hrefOverride(s) : stepHref(draftId, s)),
    [draftId, hrefOverride],
  );

  const discard = React.useCallback(async () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    dirtyRef.current = false;
    await deleteDraftWithFiles(draftId);
  }, [draftId]);

  const draft = state.status === "ready" ? state.draft : null;
  const latest = React.useCallback(() => {
    // Set before `draft` is ready to render, so it is never read empty.
    const d = draftRef.current;
    if (!d) throw new Error("The filing draft has not loaded.");
    return d;
  }, []);
  const value = React.useMemo<FilingContextValue | null>(
    () =>
      draft ? { draft, saveState, update: commit, latest, hrefFor, steps, flush, discard } : null,
    [draft, saveState, commit, latest, hrefFor, steps, flush, discard],
  );

  if (state.status === "loading") return <>{fallback}</>;
  if (state.status === "missing") return <>{notFound}</>;
  return <FilingContext.Provider value={value}>{children}</FilingContext.Provider>;
}

/** The open draft's store, or `null` outside one (a file shown with no draft around it). */
export function useOptionalFiling(): FilingContextValue | null {
  return React.useContext(FilingContext);
}

export function useFiling(): FilingContextValue {
  const ctx = React.useContext(FilingContext);
  if (!ctx) throw new Error("useFiling must be used inside <FilingProvider>");
  return ctx;
}
