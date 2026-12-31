/**
 * Data contract for the cases list (`app/(app)/cases`).
 *
 * Shared by both teams and only grows: add methods, never rename or remove one that
 * `http.ts` already implements. The sandbox (`sandbox.ts`) answers every method from
 * the demo fixtures; engineering's `http.ts` answers them from the backend as it is
 * connected. `index.ts` picks one by `NEXT_PUBLIC_DATA_SOURCE`.
 */

import type { CaseNumbering, NumberingStep } from "../numbering";
import type { CaseFileDocument, CaseRecord } from "../types";

export interface CasesRepository {
  /** Cases the signed-in advocate's office handles. */
  listOfficeCases(): Promise<CaseRecord[]>;
  /** Cases in which the signed-in person is a party. */
  listPartyCases(): Promise<CaseRecord[]>;
  /** "Today" as a date (YYYY-MM-DD). The sandbox pins it so its due dates read right. */
  today(): Promise<string>;
  /**
   * Every document in a case's case file, in the order each came into the case, with the
   * documents each order is linked to. The case file's format (section order, numbering)
   * is not data: `lib/cases/case-file-format.ts` sets it per state.
   */
  getCaseFile(caseId: string): Promise<CaseFileDocument[]>;
  /**
   * The exhibit and witness numbers on a case, and what each order did to them
   * (`lib/cases/numbering.ts`). `caseId` is a case record's id, or the case number where
   * an order's listing has no record of its own.
   */
  getNumbering(caseId: string): Promise<CaseNumbering>;
  /**
   * An order on the case was triggered: allot, remove or change the numbers its items ask
   * for, in their order, and answer the case's numbers after it. An order counts once. A
   * backend that does this itself when the order is triggered can answer the numbers as
   * they stand.
   */
  applyNumbering(
    caseId: string,
    orderKey: string,
    steps: readonly NumberingStep[],
  ): Promise<CaseNumbering>;
}
