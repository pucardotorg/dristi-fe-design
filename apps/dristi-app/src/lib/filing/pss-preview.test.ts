import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  amountClaimedText,
  debitSummaries,
  mandateSummary,
  totalChequeText,
  totalTransferText,
} from "@/components/filing/sections/preview/derive";

import { blankDebit, createBlankDraft } from "./blank";
import type { FilingDraft } from "./types";

/** The brief's sample: a NACH mandate and two failed EMIs of ₹48,000. */
function pssDraft(): FilingDraft {
  const draft = createBlankDraft("d1", null, "pss25");
  Object.assign(draft.mandate, {
    type: "nach",
    umrn: "HDFC7021807230001234",
    date: "2025-03-12",
    loanNumber: "LN-2025-004817",
    ifsc: "GJGB0040213",
    bankName: "Gujarat Gramin Bank",
    bankBranch: "Ankleshwar",
    accountNumber: "40213100008812",
    filed: "yes",
  });
  draft.debits = [
    {
      ...blankDebit(),
      amount: "48000",
      presentDate: "2026-09-05",
      dishonourDate: "2026-09-06",
      informedDate: "2026-09-08",
      returnReason: "balance-insufficient",
    },
    {
      ...blankDebit(),
      amount: "48,000",
      presentDate: "2026-10-05",
      dishonourDate: "2026-10-06",
      informedDate: "2026-10-08",
      returnReason: "exceeds-arrangement",
      transactionNumber: "TXN-77",
    },
  ];
  return draft;
}

describe("a PSS Act draft's preview (brief §8)", () => {
  it("totals the failed debits, not the blank cheque", () => {
    assert.equal(totalTransferText(pssDraft()), "₹96,000 (2 failed debits)");
  });

  it("claims the total plus interest, leaving the rate to the prayer", () => {
    assert.equal(amountClaimedText(pssDraft()), "₹96,000 + interest");
  });

  it("prints the mandate once (SYN-P1…7)", () => {
    const m = mandateSummary(pssDraft());
    assert.equal(m.typeAndUmrn, "NACH · HDFC7021807230001234");
    assert.equal(m.accusedBank, "Gujarat Gramin Bank, Ankleshwar · A/c 40213100008812");
    assert.equal(m.loanNumber, "LN-2025-004817");
    assert.equal(m.filed, "Yes");
    assert.equal(m.notFiledReason, "");
  });

  it("gives the reason when the mandate is not filed", () => {
    const draft = pssDraft();
    draft.mandate.filed = "no";
    draft.mandate.notFiledReason = "Held by the sponsor bank";
    assert.equal(mandateSummary(draft).notFiledReason, "Held by the sponsor bank");
  });

  it("prints one block per failed debit, numbered (SYN-P8…12)", () => {
    const [first, second] = debitSummaries(pssDraft());
    assert.equal(first.label, "Failed debit 1");
    assert.equal(first.amount, "₹48,000");
    assert.equal(first.presentedAndDishonoured, "05/09/2026 · 06/09/2026");
    assert.equal(first.returnReason, "Balance insufficient");
    assert.equal(second.label, "Failed debit 2");
    assert.equal(second.returnReason, "Exceeds arrangement");
    assert.equal(second.transactionNumber, "TXN-77");
  });

  it("says what is missing rather than printing blanks", () => {
    const draft = createBlankDraft("d2", null, "pss25");
    assert.equal(totalTransferText(draft), "Not provided (1 failed debit)");
    assert.equal(mandateSummary(draft).typeAndUmrn, "Not provided");
    assert.equal(debitSummaries(draft)[0].amount, "Not provided");
  });

  it("leaves a Section 138 draft's figures as they were", () => {
    const draft = createBlankDraft("d3");
    draft.cheques[0].amount = "52000";
    assert.equal(totalChequeText(draft), "₹52,000 (1 cheque)");
    assert.equal(amountClaimedText(draft), "₹52,000 + interest @ 6% p.a.");
  });
});
