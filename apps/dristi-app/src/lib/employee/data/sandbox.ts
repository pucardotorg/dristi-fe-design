/**
 * The court side without a backend: answers the contract from the demo court in
 * `lib/employee/` (`hearings.ts`, `schedule.ts`, `cases.ts`, `cognizance.ts`,
 * `bulk-reschedule.ts`, `court-docket.ts`). Design owns this file.
 *
 * Read only, so nothing is saved here and a reload answers the same. What a sitting marks
 * (`hearing-session.ts`) is laid over these lists by the screens.
 */

import { addDays, reschedulableHearings, type ReschedulableHearing } from "../bulk-reschedule";
import { COURT_CASES, type CourtCase } from "../cases";
import { causeListAsListed } from "../cause-list-days";
import { COGNIZANCE_QUEUE, cognizanceCaseById, type CognizanceCase } from "../cognizance";
import { hearingById, isoDay, type CourtHearing } from "../hearings";
import { SCHEDULING_QUEUE, type SchedulingCase } from "../schedule";
import type { CauseLists, EmployeeRepository } from "./repository";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** More days than any screen asks for at once, as a backend would cap a span. */
const MAX_DAYS = 62;

export class SandboxEmployeeRepository implements EmployeeRepository {
  constructor(private readonly today: () => string = () => isoDay(new Date())) {}

  async listCauseLists(from: string, to: string): Promise<CauseLists> {
    if (!ISO_DAY.test(from) || !ISO_DAY.test(to) || from > to) {
      throw new Error("A cause list needs a first day and a last day, in order.");
    }
    if (to > addDays(from, MAX_DAYS - 1)) {
      throw new Error(`A cause list covers at most ${MAX_DAYS} days.`);
    }
    const today = this.today();
    const lists: Record<string, CourtHearing[]> = {};
    for (let day = from; day <= to; day = addDays(day, 1)) {
      lists[day] = causeListAsListed(day, today);
    }
    return lists;
  }

  async getHearing(hearingId: string): Promise<CourtHearing | null> {
    return hearingById(hearingId) ?? null;
  }

  async listSchedulingCases(): Promise<SchedulingCase[]> {
    return SCHEDULING_QUEUE;
  }

  async listReschedulableHearings(): Promise<ReschedulableHearing[]> {
    return reschedulableHearings(this.today());
  }

  async listCourtCases(): Promise<CourtCase[]> {
    return COURT_CASES;
  }

  async listCognizanceCases(): Promise<CognizanceCase[]> {
    return COGNIZANCE_QUEUE;
  }

  async getCognizanceCase(caseId: string): Promise<CognizanceCase | null> {
    return cognizanceCaseById(caseId) ?? null;
  }
}
