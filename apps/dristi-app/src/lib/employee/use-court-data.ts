"use client";

import * as React from "react";

import { isNotIntegratedError } from "@/lib/data/source";

import type { ReschedulableHearing } from "./bulk-reschedule";
import type { CourtCase } from "./cases";
import type { CognizanceCase } from "./cognizance";
import { getEmployeeRepository, type CauseLists } from "./data";
import type { CourtHearing } from "./hearings";
import type { SchedulingCase } from "./schedule";

export type CourtDataStatus = "loading" | "ready" | "error" | "not-connected";

export type CourtData<T> = { data: T; status: CourtDataStatus; reload: () => void };

/**
 * One read of the court side's data (`lib/employee/data/`). Read when the screen opens and
 * never changed here, so other tabs need not see it. `data` is `empty` until it is ready.
 *
 * `read` and `empty` are module constants, so a render never starts a read of its own;
 * `ask` is what the read depends on, and a new one reads again.
 */
function useCourtData<T>(read: (ask: string) => Promise<T>, ask: string, empty: T): CourtData<T> {
  const [attempt, setAttempt] = React.useState(0);
  // The answer, kept with what it answers, so a new day or a retry reads as loading at once.
  const [settled, setSettled] = React.useState<{
    ask: string;
    attempt: number;
    status: CourtDataStatus;
    data: T;
  } | null>(null);

  React.useEffect(() => {
    let live = true;
    read(ask).then(
      (data) => {
        if (live) setSettled({ ask, attempt, status: "ready", data });
      },
      (error: unknown) => {
        if (!live) return;
        const status = isNotIntegratedError(error) ? "not-connected" : "error";
        setSettled({ ask, attempt, status, data: empty });
      },
    );
    return () => {
      live = false;
    };
  }, [read, ask, attempt, empty]);

  const reload = React.useCallback(() => setAttempt((n) => n + 1), []);
  if (settled?.ask !== ask || settled.attempt !== attempt) {
    return { data: empty, status: "loading", reload };
  }
  return { data: settled.data, status: settled.status, reload };
}

const NO_LISTS: CauseLists = {};
const readCauseLists = (span: string) => {
  const [from, to] = span.split("/");
  return getEmployeeRepository().listCauseLists(from, to);
};

/** The cause list for each day from `from` to `to`, as listed. */
export function useCauseLists(from: string, to: string): CourtData<CauseLists> {
  return useCourtData(readCauseLists, `${from}/${to}`, NO_LISTS);
}

const readHearing = (id: string) => getEmployeeRepository().getHearing(id);

/** One listing on today's cause list; null once ready means there is none with that id. */
export function useHearing(hearingId: string): CourtData<CourtHearing | null> {
  return useCourtData(readHearing, hearingId, null);
}

const NO_SCHEDULING: SchedulingCase[] = [];
const readScheduling = () => getEmployeeRepository().listSchedulingCases();

/** Cases waiting for a hearing date. */
export function useSchedulingCases(): CourtData<SchedulingCase[]> {
  return useCourtData(readScheduling, "", NO_SCHEDULING);
}

const NO_RESCHEDULABLE: ReschedulableHearing[] = [];
const readReschedulable = () => getEmployeeRepository().listReschedulableHearings();

/** Hearings that can be moved to another day. */
export function useReschedulableHearings(): CourtData<ReschedulableHearing[]> {
  return useCourtData(readReschedulable, "", NO_RESCHEDULABLE);
}

const NO_CASES: CourtCase[] = [];
const readCourtCases = () => getEmployeeRepository().listCourtCases();

/** Every case on this court's file. */
export function useCourtCases(): CourtData<CourtCase[]> {
  return useCourtData(readCourtCases, "", NO_CASES);
}

const NO_COMPLAINTS: CognizanceCase[] = [];
const readCognizance = () => getEmployeeRepository().listCognizanceCases();

/** Complaints waiting for cognizance. */
export function useCognizanceCases(): CourtData<CognizanceCase[]> {
  return useCourtData(readCognizance, "", NO_COMPLAINTS);
}

const readCognizanceCase = (id: string) => getEmployeeRepository().getCognizanceCase(id);

/** One complaint waiting for cognizance; null once ready means there is none with that id. */
export function useCognizanceCase(caseId: string): CourtData<CognizanceCase | null> {
  return useCourtData(readCognizanceCase, caseId, null);
}
