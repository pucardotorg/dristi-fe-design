"use client";

import { useCallback, useMemo } from "react";
import { useTranslations } from "next-intl";

import { useCourt } from "@/components/court/court-provider";
import { caseFileTree, stateExhibits } from "@/lib/cases/case-file-format";
import type { CaseFileDocument, CaseRecord } from "@/lib/cases/types";
import { useCaseNumbering } from "@/lib/cases/use-case-numbering";

/**
 * The case file as the screen shows it: the state's format (case-file.md §6.2), each
 * document's exhibit number in its name and Exhibits built from the numbers given
 * (CFL-09, CFL-31). Shared by the Case File tab and the Download dialog, so the
 * download follows the screen (CFL-10).
 */
export function useCaseFileTree(record: CaseRecord, documents: CaseFileDocument[]) {
  const t = useTranslations();
  const exhibitFor = useExhibitNumber(record.id);
  const { court } = useCourt();
  const tree = useMemo(
    () =>
      caseFileTree(
        court,
        documents,
        /* An unmarked document is said to have none, or the sample's number would return. */
        (id) => exhibitFor(id) ?? null,
        (key, values) => t(key, values),
      ),
    [court, documents, exhibitFor, t],
  );
  return { tree, exhibitFor };
}

/** The exhibit number a case file document has now, by its id (DOC-18, CFL-31). */
export function useExhibitNumber(caseId: string): (docId: string) => string | undefined {
  const { court } = useCourt();
  const state = useCaseNumbering(caseId);
  const exhibits = state.status === "ready" ? state.numbering.exhibits : undefined;
  /* Before the numbers are read, and where no backend answers them, the sample's. */
  const stored = useCallback(
    (id: string) => (exhibits ? (exhibits[id] ?? null) : undefined),
    [exhibits],
  );
  return useMemo(() => stateExhibits(court, stored), [court, stored]);
}
