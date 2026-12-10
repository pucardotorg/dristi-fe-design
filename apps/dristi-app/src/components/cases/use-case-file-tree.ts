"use client";

import { useCallback, useMemo } from "react";
import { useTranslations } from "next-intl";

import { useCourt } from "@/components/court/court-provider";
import { caseFileRegisterDocumentId } from "@/lib/cases/case-file-digital";
import { caseFileBaseId, caseFileTree, stateExhibits } from "@/lib/cases/case-file-format";
import { useSessionValue } from "@/lib/cases/demo-session";
import { documentsFile } from "@/lib/cases/documents";
import { evidenceMarksKey, parseEvidenceMarks } from "@/lib/cases/evidence-marks";
import type { CaseFileDocument, CaseRecord } from "@/lib/cases/types";

/**
 * The case file as the screen shows it: the state's format (case-file.md §6.2), each
 * document's exhibit number in its name and Exhibits built from the numbers given
 * (CFL-09, CFL-31). Shared by the Case File tab and the Download dialog, so the
 * download follows the screen (CFL-10).
 */
export function useCaseFileTree(record: CaseRecord, documents: CaseFileDocument[]) {
  const t = useTranslations();
  const { court } = useCourt();
  const marksRaw = useSessionValue(evidenceMarksKey(record.id));
  const marks = useMemo(() => parseEvidenceMarks(marksRaw), [marksRaw]);
  const register = useMemo(() => {
    try {
      return documentsFile(record).documents.map((document) => ({
        ...document,
        evidenceNumber: marks[document.id] ?? document.evidenceNumber,
      }));
    } catch {
      return [];
    }
  }, [record, marks]);
  /**
   * What marking a document marks, and the number it already has. One that is a
   * Documents row is marked there, so both places show it; anything else is marked as
   * the case file item itself. A copy (CFL-04) resolves to the document it shows.
   */
  const evidenceTarget = useCallback(
    (nodeId: string, title?: string) => {
      const baseId = caseFileBaseId(nodeId);
      const id = caseFileRegisterDocumentId(baseId);
      const document = id ? register.find((item) => item.id === id) : undefined;
      if (document) {
        return {
          key: document.id,
          title: title ?? document.title,
          number: document.evidenceNumber,
        };
      }
      const key = `casefile:${baseId}`;
      return { key, title: title ?? baseId, number: marks[key] ?? null };
    },
    [register, marks],
  );
  const storedExhibit = useCallback(
    (id: string) => evidenceTarget(id).number ?? undefined,
    [evidenceTarget],
  );
  const tree = useMemo(
    () => caseFileTree(court, documents, storedExhibit, (key, values) => t(key, values)),
    [court, documents, storedExhibit, t],
  );
  /* The number each document shows, the sample case's own included, so one that
     already has a number is not offered Mark as evidence again (CFL-31). */
  const exhibitFor = useMemo(
    () => stateExhibits(court, documents, storedExhibit),
    [court, documents, storedExhibit],
  );
  return { tree, register, marks, evidenceTarget, exhibitFor };
}
