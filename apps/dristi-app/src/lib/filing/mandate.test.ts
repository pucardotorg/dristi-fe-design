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
  pssDispatchIssue,
  pssDispatchLate,
  pssNoticeDeadline,
  pssServiceInFuture,
} from "./mandate";
import { jurisdictionDetails } from "./details";
import { jurisdictionByPayee, jurisdictionComplete, sectionComplete } from "./selectors";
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

describe("a PSS Act demand notice's dispatch date (LDN-2)", () => {
  /** One debit dishonoured 6 Sept, the bank telling the complainant on 8 Sept. */
  function noticeDraft(dispatchDate: string): FilingDraft {
    const draft = createBlankDraft("d1", null, "pss25");
    draft.mandate = fullMandate();
    draft.debits = [fullDebit()];
    draft.notices[0].dispatchDate = dispatchDate;
    return draft;
  }

  it("may fall on the day of dishonour", () => {
    assert.equal(pssDispatchIssue(noticeDraft("2026-09-06"), 0, TODAY), undefined);
  });

  it("cannot be before every debit was dishonoured", () => {
    assert.deepEqual(pssDispatchIssue(noticeDraft("2026-09-05"), 0, TODAY), {
      kind: "beforeDishonour",
      firstDishonour: "2026-09-06",
      severalDebits: false,
    });
  });

  it("needs only one debit dishonoured on or before it", () => {
    const draft = noticeDraft("2026-09-10");
    draft.debits.push(fullDebit({ dishonourDate: "2026-10-06", informedDate: "2026-10-07" }));
    assert.equal(pssDispatchIssue(draft, 0, TODAY), undefined);
  });

  it("cannot be after today", () => {
    assert.deepEqual(pssDispatchIssue(noticeDraft("2026-11-27"), 0, TODAY), { kind: "future" });
  });

  it("warns, never blocks, past 30 days from the bank telling the complainant", () => {
    assert.equal(pssDispatchLate(noticeDraft("2026-10-08"), 0), false);
    const late = noticeDraft("2026-10-09");
    assert.equal(pssDispatchLate(late, 0), true);
    assert.equal(pssDispatchIssue(late, 0, TODAY), undefined);
  });

  it("is late only when it is late for every debit dishonoured before it", () => {
    const draft = noticeDraft("2026-10-20");
    draft.debits.push(fullDebit({ dishonourDate: "2026-10-01", informedDate: "2026-10-02" }));
    assert.equal(pssDispatchLate(draft, 0), false);
  });

  it("is due 30 days after the bank told the complainant, counted like the warning", () => {
    assert.equal(pssNoticeDeadline(noticeDraft(""), 0), "2026-10-08");
    const draft = noticeDraft("2026-09-10");
    draft.debits.push(fullDebit({ dishonourDate: "2026-10-06", informedDate: "2026-10-07" }));
    // Only the first debit was dishonoured by the dispatch date.
    assert.equal(pssNoticeDeadline(draft, 0), "2026-10-08");
    draft.notices[0].dispatchDate = "";
    assert.equal(pssNoticeDeadline(draft, 0), "2026-11-06");
    draft.debits.forEach((d) => (d.informedDate = ""));
    assert.equal(pssNoticeDeadline(draft, 0), undefined);
  });

  it("is served on a date that is not after today (LDN-6, LDN-7)", () => {
    const n = noticeDraft("2026-09-06").notices[0];
    assert.equal(pssServiceInFuture({ ...n, delivered: "yes", deliveryDate: TODAY }, TODAY), false);
    assert.equal(
      pssServiceInFuture({ ...n, delivered: "yes", deliveryDate: "2026-11-27" }, TODAY),
      true,
    );
    assert.equal(
      pssServiceInFuture({ ...n, delivered: "no", returnDate: "2026-11-27" }, TODAY),
      true,
    );
  });

  it("is checked against the debits, not the blank cheque, for the sections rail", () => {
    const draft = noticeDraft("2026-09-05");
    draft.notices[0] = {
      ...draft.notices[0],
      natureDebt: "loan",
      modeService: "rpad",
      delivered: "yes",
      deliveryDate: "2026-09-08",
      paymentStatus: "none",
    };
    assert.equal(sectionComplete(draft, "demand-notice"), false);
    draft.notices[0].dispatchDate = "2026-09-06";
    assert.equal(sectionComplete(draft, "demand-notice"), true);
  });
});

describe("a PSS Act draft's jurisdiction (§6)", () => {
  /** A PSS draft whose notice was served on 8 Sept, filed on 1 Oct: within time. */
  function jurisdictionDraft(caseType: FilingDraft["caseType"]): FilingDraft {
    const draft = createBlankDraft("d1", null, caseType);
    draft.notices[0] = {
      ...draft.notices[0],
      dispatchDate: "2026-09-06",
      delivered: "yes",
      deliveryDate: "2026-09-08",
    };
    draft.jurisdiction = {
      ...draft.jurisdiction,
      // An answer left over from the cheque screen, which a PSS draft never shows.
      deposited: "no",
      drawerPolice: "Ankleshwar",
      filingDate: "2026-10-01",
    };
    return draft;
  }

  it("is always decided by the complainant's branch (JUR-2…5, Q-3)", () => {
    assert.equal(jurisdictionByPayee(jurisdictionDraft("pss25")), true);
    assert.equal(jurisdictionByPayee(jurisdictionDraft("s138")), false);
  });

  it("needs the complainant's bank, never the accused's police station", () => {
    const draft = jurisdictionDraft("pss25");
    assert.equal(jurisdictionComplete(draft), false);
    draft.jurisdiction = {
      ...draft.jurisdiction,
      ifsc: "SBIN0001234",
      payeeBankName: "State Bank of India",
      payeeBankBranch: "Bharuch",
      payeePolice: "Bharuch City",
    };
    assert.equal(jurisdictionComplete(draft), true);
    // The same answers on a Section 138 draft follow its own deposit answer, "no".
    assert.equal(jurisdictionComplete({ ...draft, caseType: "s138" }), true);
  });

  it("sends the complainant's bank to the case", () => {
    const draft = jurisdictionDraft("pss25");
    draft.jurisdiction.ifsc = "SBIN0001234";
    const body = jurisdictionDetails(draft);
    assert.equal(body?.cheque_deposited_by_payee, true);
    assert.equal(body?.payee_ifsc_code, "SBIN0001234");
    assert.equal(body?.drawer_bank_police_station, undefined);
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
