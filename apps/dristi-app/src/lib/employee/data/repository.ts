/**
 * The court side's contract: what its case lists and one listing or complaint may read.
 *
 * Two implementations answer it: the sandbox (`./sandbox.ts`, design) and the backend
 * (`./http.ts`, engineering, filled in as endpoints arrive); `./index.ts` picks one by
 * `NEXT_PUBLIC_DATA_SOURCE`, and screens do not change.
 *
 * Shared by both teams and only grows: add methods (each with a one-line comment on what
 * it returns) and optional fields; never rename or remove one that `http.ts` already
 * implements. No method takes the signed-in person's id: the backend knows who is asking.
 *
 * Register cases and Scrutiny have contracts of their own (`../register-cases/data`,
 * `../scrutiny/data`).
 */

import type { ReschedulableHearing } from "../bulk-reschedule";
import type { CourtCase } from "../cases";
import type { CognizanceCase } from "../cognizance";
import type { CourtHearing } from "../hearings";
import type { SchedulingCase } from "../schedule";

/** The hearings listed on each day, by day (`YYYY-MM-DD`), in the court's serial. */
export type CauseLists = Readonly<Record<string, CourtHearing[]>>;

export interface EmployeeRepository {
  /**
   * This court's cause list for every day from `from` to `to`, both included, as listed:
   * without what this sitting has marked since. A day with nothing listed is empty.
   */
  listCauseLists(from: string, to: string): Promise<CauseLists>;
  /** One listing on today's cause list, or null when today has none with that id. */
  getHearing(hearingId: string): Promise<CourtHearing | null>;
  /** Cases waiting for a hearing date. */
  listSchedulingCases(): Promise<SchedulingCase[]>;
  /** Hearings listed from today on that can still be moved to another day, by day. */
  listReschedulableHearings(): Promise<ReschedulableHearing[]>;
  /** Every case on this court's file. */
  listCourtCases(): Promise<CourtCase[]>;
  /** Registered complaints waiting for cognizance, in register order. */
  listCognizanceCases(): Promise<CognizanceCase[]>;
  /** One complaint waiting for cognizance, or null when none has that id. */
  getCognizanceCase(caseId: string): Promise<CognizanceCase | null>;
}
