import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { blankDebit, blankMandate, createBlankDraft, migrateDraft } from "./blank";
import {
  debitComplete,
  debitIssues,
  debitReasonNeedsCheck,
  mandateComplete,
  mandateDateIssue,
  mandateSectionComplete,
} from "./mandate";
import { sectionComplete } from "./selectors";
import { stepTitle } from "./steps";
import type { FailedDebit, FilingDraft, Mandate } from "./types";

const TODAY = "2026-11-26";

function fullMandate(over: Partial<Mandate> = {}): Mandate {
  return {
    ...blankMandate(),
    type: "nach",
    date: "2025-03-12",
    ifsc: "GJGB0040213",
    bankName: "Gujarat Gramin Bank",
    bankBranch: "Ankleshwar",
    accountNumber: "40213100008812",
    filed: "yes",
    ...over,
  };
}

function fullDebit(over: Partial<FailedDebit> = {}): FailedDebit {
  return {
    ...blankDebit(),
    amount: "48000",
    presentDate: "2026-09-05",
    dishonourDate: "2026-09-06",
    informedDate: "2026-09-08",
    returnReason: "balance-insufficient",
    ...over,
  };
}

describe("the mandate", () => {
  it("is complete with every required field, UMRN and loan number left blank", () => {
    assert.equal(mandateComplete(fullMandate(), TODAY), true);
    assert.equal(mandateComplete(blankMandate(), TODAY), false);
  });

  it("needs a reason when it is not filed with the complaint (MND-10)", () => {
    assert.equal(mandateComplete(fullMandate({ filed: "no" }), TODAY), false);
    assert.equal(
      mandateComplete(fullMandate({ filed: "no", notFiledReason: "Lost by the lender" }), TODAY),
      true,
    );
  });

  it("needs a valid IFSC", () => {
    assert.equal(mandateComplete(fullMandate({ ifsc: "GJGB040213" }), TODAY), false);
  });

  it("cannot be dated after today", () => {
    assert.equal(mandateDateIssue(fullMandate({ date: "2026-11-27" }), TODAY), "future");
    assert.equal(mandateDateIssue(fullMandate({ date: TODAY }), TODAY), undefined);
    assert.equal(mandateComplete(fullMandate({ date: "2026-11-27" }), TODAY), false);
  });
});

describe("a failed debit's dates", () => {
  const m = fullMandate();

  it("may each fall on the same day as the step before", () => {
    const sameDay = fullDebit({
      presentDate: m.date,
      dishonourDate: m.date,
      informedDate: m.date,
    });
    assert.deepEqual(debitIssues(sameDay, m, TODAY), {});
  });

  it("follow the debit's life: mandate, presented, dishonoured, bank informed", () => {
    assert.deepEqual(debitIssues(fullDebit({ presentDate: "2025-03-11" }), m, TODAY), {
      presentDate: "beforeMandate",
    });
    assert.deepEqual(debitIssues(fullDebit({ dishonourDate: "2026-09-04" }), m, TODAY), {
      dishonourDate: "beforePresented",
    });
    assert.deepEqual(debitIssues(fullDebit({ informedDate: "2026-09-05" }), m, TODAY), {
      informedDate: "beforeDishonour",
    });
  });

  it("cannot be after today", () => {
    const issues = debitIssues(fullDebit({ informedDate: "2026-12-01" }), m, TODAY);
    assert.equal(issues.informedDate, "future");
  });

  it("report nothing while a field is still empty", () => {
    assert.deepEqual(debitIssues(blankDebit(), m, TODAY), {});
  });
});

describe("a failed debit", () => {
  const m = fullMandate();

  it("is complete without the optional transaction number", () => {
    assert.equal(debitComplete(fullDebit(), m, TODAY), true);
  });

  it("needs an amount above zero", () => {
    assert.equal(debitIssues(fullDebit({ amount: "0" }), m, TODAY).amount, "notPositive");
    assert.equal(debitComplete(fullDebit({ amount: "0" }), m, TODAY), false);
  });

  it("is incomplete while a date is wrong", () => {
    assert.equal(debitComplete(fullDebit({ dishonourDate: "2026-09-01" }), m, TODAY), false);
  });

  it("warns, never blocks, on a reason S-25 may not cover (DBT-5)", () => {
    assert.equal(debitReasonNeedsCheck(fullDebit({ returnReason: "other" })), true);
    assert.equal(debitReasonNeedsCheck(fullDebit()), false);
    assert.equal(debitComplete(fullDebit({ returnReason: "other" }), m, TODAY), true);
  });
});

describe("the step on a PSS Act draft", () => {
  function pssDraft(): FilingDraft {
    const draft = createBlankDraft("d1", null, "pss25");
    draft.mandate = fullMandate();
    draft.debits = [fullDebit(), fullDebit({ amount: "52000" })];
    return draft;
  }

  it("is complete when the mandate and every failed debit are", () => {
    assert.equal(mandateSectionComplete(pssDraft(), TODAY), true);
    const one = pssDraft();
    one.debits[1].returnReason = "";
    assert.equal(mandateSectionComplete(one, TODAY), false);
  });

  it("is judged on the mandate, not the cheques it leaves blank", () => {
    assert.equal(sectionComplete(pssDraft(), "cheque"), true);
    assert.equal(sectionComplete(createBlankDraft("d2"), "cheque"), false);
  });

  it("is named for what it holds", () => {
    assert.equal(stepTitle("cheque", "pss25"), "Mandate & failed debit");
    assert.equal(stepTitle("cheque", "s138"), "Cheque & return memo");
    assert.equal(stepTitle("demand-notice", "pss25"), stepTitle("demand-notice", "s138"));
  });
});

describe("migrating a draft saved before this screen", () => {
  it("gives it a blank mandate and one failed debit", () => {
    const old = createBlankDraft("d1", null, "pss25") as Partial<FilingDraft>;
    delete old.mandate;
    delete old.debits;
    const draft = migrateDraft(old as FilingDraft);
    assert.deepEqual(draft.mandate, blankMandate());
    assert.equal(draft.debits.length, 1);
  });
});
