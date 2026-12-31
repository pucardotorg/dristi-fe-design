import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isNotIntegratedError, selectRepository } from "@/lib/data/source";

import { COURT_CASES } from "../cases";
import { COGNIZANCE_QUEUE } from "../cognizance";
import { hearingsForDay, isSittingDay } from "../hearings";
import { SCHEDULING_QUEUE } from "../schedule";
import { HttpEmployeeRepository } from "./http";
import type { EmployeeRepository } from "./repository";
import { SandboxEmployeeRepository } from "./sandbox";

const TODAY = "2026-10-22";
const sandbox = new SandboxEmployeeRepository(() => TODAY);

describe("the court side's sandbox", () => {
  it("answers every day of a span, today's from the live list", async () => {
    const lists = await sandbox.listCauseLists("2026-10-19", "2026-10-25");
    assert.equal(Object.keys(lists).length, 7);
    assert.deepEqual(lists[TODAY], hearingsForDay(TODAY, TODAY));
    for (const [day, listed] of Object.entries(lists)) {
      if (!isSittingDay(day)) assert.equal(listed.length, 0, day);
    }
  });

  it("refuses a span that is backwards, too long or not days", async () => {
    await assert.rejects(sandbox.listCauseLists("2026-10-23", TODAY));
    await assert.rejects(sandbox.listCauseLists(TODAY, "2027-10-22"));
    await assert.rejects(sandbox.listCauseLists("today", "tomorrow"));
  });

  it("finds one listing or complaint, and answers null for an id it doesn't have", async () => {
    const [hearing] = hearingsForDay(TODAY, TODAY);
    assert.equal((await sandbox.getHearing(hearing.id))?.caseNumber, hearing.caseNumber);
    assert.equal(await sandbox.getHearing("none"), null);
    const [complaint] = COGNIZANCE_QUEUE;
    assert.equal((await sandbox.getCognizanceCase(complaint.id))?.id, complaint.id);
    assert.equal(await sandbox.getCognizanceCase("none"), null);
  });

  it("answers the whole of each list", async () => {
    assert.equal((await sandbox.listSchedulingCases()).length, SCHEDULING_QUEUE.length);
    assert.equal((await sandbox.listCourtCases()).length, COURT_CASES.length);
    assert.equal((await sandbox.listCognizanceCases()).length, COGNIZANCE_QUEUE.length);
    assert.ok((await sandbox.listReschedulableHearings()).every((row) => row.date >= TODAY));
  });
});

describe("the court side against the backend", () => {
  it("says a list is not connected yet, never an empty list", async () => {
    const repository = selectRepository<EmployeeRepository>("api", "employee", {
      sandbox: () => sandbox,
      http: () => new HttpEmployeeRepository(),
    });
    await assert.rejects(repository.listCourtCases(), isNotIntegratedError);
  });
});
