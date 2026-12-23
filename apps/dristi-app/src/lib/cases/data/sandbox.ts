/**
 * The cases sandbox: the demo fixtures, read-only. Design owns this file.
 *
 * Plain arrays, so it also works in server components (the cases list renders on the
 * server). The demo is frozen on `FIXTURE_TODAY` so "due in 3 days" always reads right.
 *
 * Exhibit and witness numbers are the exception: orders give them, so they are kept in
 * this browser, one record per state and case, and survive a reload as the orders do.
 * "Reset sandbox data" clears them (`resetNumbering`).
 */

import { browserCourt } from "@/lib/court/browser";
import type { CourtId } from "@/lib/court/profiles";
import { casePeopleFor } from "@/lib/employee/case-people";

import CASE_FILE from "../case-file-dummy.json";
import { openingExhibits } from "../case-file-format";
import { CASES, FIXTURE_TODAY } from "../fixtures";
import {
  applyNumbering,
  openingNumbering,
  openingWitnessNumbers,
  type CaseNumbering,
  type NumberingStep,
} from "../numbering";
import { numberedPeople } from "../parties";
import { findCaseRecord, PARTY_CASES } from "../party-cases";
import type { CaseFileDocument, CaseRecord } from "../types";
import type { CasesRepository } from "./repository";

const NUMBERING_KEY = "dristi.case-numbering.v1";

/** By `<state>:<case>`: each state numbers in its own sequences. */
type NumberingBook = Record<string, CaseNumbering>;

function readBook(): NumberingBook {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(NUMBERING_KEY) ?? "{}");
    // Only this file writes the key, and always a NumberingBook.
    return value && typeof value === "object" ? (value as NumberingBook) : {};
  } catch {
    return {};
  }
}

/** The numbers a case opens with: the sample exhibits, and its people's sample numbers. */
function opening(court: CourtId, caseId: string): CaseNumbering {
  const record = findCaseRecord(caseId);
  let people: { id: string; side: string; numberIndex?: number }[];
  if (record) {
    people = numberedPeople(record);
  } else {
    /* A listing's case, known by its number: its people carry "PW-2" as their role. */
    people = casePeopleFor({
      caseNumber: caseId,
      parties: { complainant: "", accused: "" },
      counsel: [],
    }).people.map((person) => {
      const index = /^[PDC]W-(\d+)$/.exec(person.role)?.[1];
      return { id: person.id, side: person.side, numberIndex: index ? Number(index) : undefined };
    });
  }
  return openingNumbering(openingExhibits(court), openingWitnessNumbers(court, people));
}

/** Back to the opening numbers. The orders that gave the others are reset with them. */
export function resetNumbering(): void {
  try {
    window.localStorage.removeItem(NUMBERING_KEY);
  } catch {
    // Blocked storage kept nothing to clear.
  }
}

export class SandboxCasesRepository implements CasesRepository {
  async listOfficeCases(): Promise<CaseRecord[]> {
    return CASES;
  }
  async listPartyCases(): Promise<CaseRecord[]> {
    return PARTY_CASES;
  }
  async today(): Promise<string> {
    return FIXTURE_TODAY;
  }
  /**
   * The fictional PDF pack under /case-file/, the same for every case, as the Documents
   * and Orders tabs read it. The links between orders and documents are sample data.
   */
  async getCaseFile(caseId: string): Promise<CaseFileDocument[]> {
    void caseId;
    // JSON widens `category` to string. The fixture is written to CaseFileDocument and
    // case-file-format.test.ts reads it back through this method.
    return CASE_FILE.documents as CaseFileDocument[];
  }
  async getNumbering(caseId: string): Promise<CaseNumbering> {
    const court = browserCourt();
    return readBook()[`${court}:${caseId}`] ?? opening(court, caseId);
  }
  async applyNumbering(
    caseId: string,
    orderKey: string,
    steps: readonly NumberingStep[],
  ): Promise<CaseNumbering> {
    const court = browserCourt();
    const book = readBook();
    const key = `${court}:${caseId}`;
    const next = applyNumbering(court, book[key] ?? opening(court, caseId), orderKey, steps);
    // A failed save rejects: a number that was not kept must not be shown as given.
    window.localStorage.setItem(NUMBERING_KEY, JSON.stringify({ ...book, [key]: next }));
    return next;
  }
}
