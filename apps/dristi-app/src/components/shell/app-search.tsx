"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { FileCheckIcon, FileTextIcon } from "lucide-react";

import { toDisplayDate } from "@/lib/filing/format";
import { caseTitle, draftTitle } from "@/lib/filing/selectors";
import { draftBase, stepHref } from "@/lib/filing/steps";
import { useMounted } from "@/lib/filing/store";
import type { FilingDraft } from "@/lib/filing/types";
import { DRAFTING, useCaseList } from "@/lib/filing/use-case-list";
import { useDrafts } from "@/lib/filing/use-drafts";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Identifier } from "@/components/chrome/identifier";
import { useTranslations } from "next-intl";

/**
 * The app's search, opened from the rail.
 *
 * It used to be a pill in the filings area's own top bar, which is the only place in the
 * product that had one — so search existed on four screens and nowhere else, and the rail
 * carried a Search row that said it was not built. The row is the search now: one
 * entry point, on the chrome every area shares, reachable from anywhere with ⌘K.
 *
 * Drafts come from the backend case list, so they are found on any device. Filed cases
 * are still the ones this browser holds, until filing itself is kept by the backend.
 */

/** Everything a filing can be found by: the parties named in it and its case-file number. */
function haystack(draft: FilingDraft): string {
  const parties = [
    ...draft.complainants.flatMap((c) => [c.name, c.entName, c.rep.name, c.poaHolder.name]),
    ...draft.accused.map((a) => a.name),
  ];
  return [...parties, draft.sign.caseFileNumber ?? ""].filter(Boolean).join(" ").toLowerCase();
}

/** A filed case opens at Preview. */
function filedHref(draft: FilingDraft): string {
  return stepHref(draft.id, "preview");
}

function Results({ onNavigate }: { onNavigate: () => void }) {
  const t = useTranslations();
  const router = useRouter();
  const { ready: filedReady, filed } = useDrafts();
  const { state: caseList, reload: reloadCases } = useCaseList(DRAFTING);
  const drafts = caseList.status === "ready" ? caseList.cases : [];
  const ready = filedReady && caseList.status !== "loading";
  const [query, setQuery] = React.useState("");

  const needle = query.trim().toLowerCase();
  const matchedDrafts = drafts.filter(
    (c) => !needle || caseTitle(c).toLowerCase().includes(needle),
  );
  const matchedFiled = filed.filter((d) => !needle || haystack(d).includes(needle));
  // Only a list the backend answered can say there are no drafts: one that failed or isn't
  // connected says so instead, so it never reads as "you haven't started".
  const draftsUnread = caseList.status === "failed" || caseList.status === "not-connected";
  const nothingStored = ready && !draftsUnread && drafts.length === 0 && filed.length === 0;

  function open(href: string) {
    onNavigate();
    router.push(href);
  }

  return (
    /* Filtering is ours, not cmdk's: a filing is found by the parties in it and its
       case-file number — neither of which is the label on the row. */
    <Command shouldFilter={false} label={t("appSearch_searchYourFilings")}>
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder={t("appSearch_searchByPartyNameOrCase")}
      />
      <CommandList>
        {!ready ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-center gap-2 py-6 text-body-compact text-muted-foreground"
          >
            <Spinner className="size-4" />
            {t("appSearch_readingYourFilings")}
          </div>
        ) : draftsUnread && !needle ? null : (
          <CommandEmpty className="text-body-compact text-muted-foreground">
            {nothingStored ? t("appSearch_youHaventStartedAFilingYet") : t("appSearch_noMatches")}
          </CommandEmpty>
        )}

        {/* Not connected is a known state, not a failure: no retry (AGENTS.md, Data). */}
        {ready && caseList.status === "not-connected" ? (
          <p role="status" className="px-3 py-3 text-body-compact text-muted-foreground">
            {t("useDrafts_draftsArentConnectedYet")}
          </p>
        ) : null}
        {ready && caseList.status === "failed" ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 text-body-compact text-destructive"
          >
            {t("filingsDashboard_weCouldntReadYourDrafts")}
            <Button variant="outline" size="sm" onClick={reloadCases}>
              {t("filingsDashboard_tryAgain")}
            </Button>
          </div>
        ) : null}

        {matchedDrafts.length > 0 ? (
          <CommandGroup heading={t("appSearch_drafts")}>
            {matchedDrafts.map((d) => (
              <CommandItem key={d.id} value={d.id} onSelect={() => open(draftBase(d.id))}>
                <FileTextIcon aria-hidden className="text-muted-foreground" />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-body-compact font-medium text-foreground">
                    {caseTitle(d)}
                  </span>
                  <span className="truncate text-caption text-muted-foreground">
                    {t.rich("appSearch_savedToDisplayDate", {
                      toDisplayDate: toDisplayDate(d.updatedAt.slice(0, 10)),
                      span: (chunks) => <span className="tabular-nums">{chunks}</span>,
                    })}
                  </span>
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {matchedFiled.length > 0 ? (
          <CommandGroup heading={t("appSearch_filedCases")}>
            {matchedFiled.map((d) => (
              <CommandItem key={d.id} value={d.id} onSelect={() => open(filedHref(d))}>
                <FileCheckIcon aria-hidden className="text-muted-foreground" />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-body-compact font-medium text-foreground">
                    {draftTitle(d)}
                  </span>
                  <span className="truncate text-caption text-muted-foreground">
                    {/* A command result is an option — no control nested inside it. */}
                    {d.sign.caseFileNumber ? (
                      <Identifier
                        value={d.sign.caseFileNumber}
                        label={t("appSearch_caseNumber")}
                        copyable={false}
                      />
                    ) : (
                      t("appSearch_noCaseNumber")
                    )}
                    {d.filedAt ? (
                      <>
                        {t.rich("appSearch_filedToDisplayDate", {
                          toDisplayDate: toDisplayDate(d.filedAt.slice(0, 10)),
                          span: (chunks) => <span className="tabular-nums">{chunks}</span>,
                        })}
                      </>
                    ) : null}
                  </span>
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
      </CommandList>
    </Command>
  );
}

/** ⌘ on a Mac, Ctrl everywhere else — read after mount so the markup matches the server. */
function useShortcutLabel() {
  const mounted = useMounted();
  if (!mounted) return "⌘K";
  return navigator.userAgent.includes("Mac") ? "⌘K" : "Ctrl K";
}

type AppSearchValue = { open: () => void; shortcut: string };

const AppSearchContext = React.createContext<AppSearchValue | null>(null);

/** Opens the app's search. Available anywhere inside the shell. */
export function useAppSearch(): AppSearchValue {
  const ctx = React.useContext(AppSearchContext);
  if (!ctx) throw new Error("useAppSearch must be used inside <AppSearchProvider>");
  return ctx;
}

/** Holds the dialog and the ⌘K binding for the whole shell. */
export function AppSearchProvider({ children }: { children: React.ReactNode }) {
  const t = useTranslations();
  const [open, setOpen] = React.useState(false);
  const shortcut = useShortcutLabel();

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const value = React.useMemo<AppSearchValue>(
    () => ({ open: () => setOpen(true), shortcut }),
    [shortcut],
  );

  return (
    <AppSearchContext.Provider value={value}>
      {children}
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title={t("appSearch_searchYourFilings")}
        description={t("appSearch_findADraftOrAFiled")}
      >
        <Results onNavigate={() => setOpen(false)} />
      </CommandDialog>
    </AppSearchContext.Provider>
  );
}
