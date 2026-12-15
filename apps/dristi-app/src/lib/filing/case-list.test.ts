import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { blankAccused, blankComplainant } from "./blank";
import { toCaseSummary, type CaseListItem } from "./data/cases-api";
import { SandboxCaseFiling, memoryCaseStore, type CaseStore } from "./data/indexeddb";
import { accusedBodies, complainantBodies } from "./parties";

const ROW: CaseListItem = {
  case_id: "case-1",
  case_type: "CHEQUE_BOUNCE",
  status: "DRAFT_IN_PROGRESS",
  party_title: "Asha Menon vs Ravi Kumar",
  cause_of_action_date: "2026-10-01",
  created_at: "2026-10-02T10:00:00Z",
  updated_at: "2026-10-03T10:00:00Z",
  filed_at: null,
};

describe("toCaseSummary", () => {
  it("reads a cheque bounce row", () => {
    assert.deepEqual(toCaseSummary(ROW), {
      id: "case-1",
      caseType: "s138",
      status: "DRAFT_IN_PROGRESS",
      partyTitle: "Asha Menon vs Ravi Kumar",
      causeOfActionDate: "2026-10-01",
      createdAt: "2026-10-02T10:00:00Z",
      updatedAt: "2026-10-03T10:00:00Z",
      filedAt: null,
      // A backend older than the involved list lists only the caller's own filings.
      myRole: null,
      filingSide: true,
      signaturesDone: null,
      signaturesTotal: null,
      mySignatureOwed: false,
      amountDue: null,
      filingNumber: null,
      caseNumber: null,
    });
  });

  it("reads the caller's part, the signatures and the amount due", () => {
    const summary = toCaseSummary({
      ...ROW,
      status: "PENDING_PAYMENT",
      my_role: "COMPLAINANT",
      filing_side: false,
      signatures_done: 2,
      signatures_total: 2,
      my_signature_owed: false,
      amount_due: "1250.50",
    });
    assert.equal(summary?.myRole, "COMPLAINANT");
    assert.equal(summary?.filingSide, false);
    assert.equal(summary?.signaturesDone, 2);
    assert.equal(summary?.signaturesTotal, 2);
    assert.equal(summary?.mySignatureOwed, false);
    assert.equal(summary?.amountDue, 1250.5);
  });

  it("reads a part, a count or an amount it does not know as none", () => {
    const summary = toCaseSummary({
      ...ROW,
      my_role: "JUDGE",
      signatures_done: -1,
      amount_due: "lots",
    });
    assert.equal(summary?.myRole, null);
    assert.equal(summary?.signaturesDone, null);
    assert.equal(summary?.amountDue, null);
  });

  it("drops a case type with no filing flow, and a status this build does not know", () => {
    assert.equal(toCaseSummary({ ...ROW, case_type: "OTHER" }), null);
    assert.equal(toCaseSummary({ ...ROW, status: "ARCHIVED" }), null);
  });

  it("reads a blank title as none", () => {
    assert.equal(toCaseSummary({ ...ROW, party_title: "  " })?.partyTitle, null);
  });
});

function complainant() {
  const c = blankComplainant();
  c.name = "Asha Menon";
  c.mobile = "9876543210";
  return c;
}

function accused() {
  const a = blankAccused();
  a.name = "Ravi Kumar";
  return a;
}

function sandboxAs(store: CaseStore, mobile: string) {
  return new SandboxCaseFiling(store, async () => ({ name: "Filer", mobile }));
}

describe("SandboxCaseFiling.listCases", () => {
  it("lists only cases something was saved to", async () => {
    const api = sandboxAs(memoryCaseStore(), "8009460966");
    await api.startDraft();
    assert.deepEqual(await api.listCases(["DRAFT_IN_PROGRESS"]), []);
  });

  it("titles a case once both sides are on it, and reads the cause of action date", async () => {
    const api = sandboxAs(memoryCaseStore(), "8009460966");
    const { caseId } = await api.startDraft();
    await api.addParty(caseId, "complainants", complainantBodies(complainant())[0]);
    assert.equal((await api.listCases([]))[0].partyTitle, null);

    await api.addParty(caseId, "accused", accusedBodies(accused())[0]);
    await api.saveDetails(caseId, "jurisdiction_limitation", {
      cause_of_action_date: "2026-10-01",
    });
    const [row] = await api.listCases(["DRAFT_IN_PROGRESS"]);
    assert.equal(row.id, caseId);
    assert.equal(row.partyTitle, "Asha Menon vs Ravi Kumar");
    assert.equal(row.causeOfActionDate, "2026-10-01");
    assert.equal(row.status, "DRAFT_IN_PROGRESS");
  });

  it("shows each account only the cases it started", async () => {
    const store = memoryCaseStore();
    const mine = sandboxAs(store, "8009460966");
    const theirs = sandboxAs(store, "9123456789");
    const { caseId } = await mine.startDraft();
    await mine.saveDetails(caseId, "jurisdiction_limitation", { police_station: "Kollam" });

    assert.deepEqual(
      (await mine.listCases([])).map((c) => c.id),
      [caseId],
    );
    assert.deepEqual(await theirs.listCases([]), []);
  });

  it("filters by status and lists the most recently changed first", async () => {
    const api = sandboxAs(memoryCaseStore(), "8009460966");
    const first = (await api.startDraft()).caseId;
    await api.saveDetails(first, "jurisdiction_limitation", { police_station: "A" });
    const second = (await api.startDraft()).caseId;
    await api.saveDetails(second, "jurisdiction_limitation", { police_station: "B" });
    // Touch the first again, so it is the newest.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await api.saveDetails(first, "jurisdiction_limitation", { police_station: "C" });

    assert.deepEqual(
      (await api.listCases(["DRAFT_IN_PROGRESS"])).map((c) => c.id),
      [first, second],
    );
    assert.deepEqual(await api.listCases(["PENDING_SIGN"]), []);
  });
});
