import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createBlankDraft } from "./blank";
import { addDays, todayIso } from "./format";
import {
  chequeComplete,
  chequeDateIssue,
  chequeFullyComplete,
  chequePresentIssue,
  chequePresentedLate,
  chequeReturnIssue,
  chequeValidUntil,
  futureServedNotice,
  isDelayed,
  limitationDeadline,
  limitationView,
  noticeDispatchIssue,
  noticeDispatchLate,
  noticeServiceIssue,
  sectionComplete,
} from "./selectors";
import type { FilingDraft } from "./types";

/** A draft with one cheque returned on 1 Aug and its notice sent and served. */
function dated(): FilingDraft {
  const d = createBlankDraft("draft-limitation");
  d.cheques[0].returnDate = "2026-08-01";
  d.notices[0].dispatchDate = "2026-08-10";
  d.notices[0].delivered = "yes";
  d.notices[0].deliveryDate = "2026-08-14";
  d.jurisdiction.filingDate = "2026-09-10";
  // The jurisdiction branch that grounds the case, complete for either deposited answer.
  d.jurisdiction.ifsc = "SBIN0000001";
  d.jurisdiction.payeeBankName = "State Bank of India";
  d.jurisdiction.payeeBankBranch = "MG Road";
  d.jurisdiction.payeePolice = "Kollam East";
  d.jurisdiction.drawerPolice = "Fort";
  return d;
}

describe("the limitation chain — return, notice, service, cause of action, filing", () => {
  it("takes the cause of action as 16 days after service", () => {
    const lim = limitationView(dated());
    assert.equal(lim.causeDate, "2026-08-30");
    assert.equal(lim.causeDerived, true);
    assert.equal(lim.elapsed, 11);
    assert.equal(lim.withinLimit, true);
  });

  it("follows the PRD's example, and a filing on the last day is on time (JUR-9)", () => {
    const d = dated();
    d.notices[0].deliveryDate = "2026-10-25";
    d.jurisdiction.filingDate = "2026-12-10";
    const lim = limitationView(d);
    assert.equal(lim.causeDate, "2026-11-10");
    assert.equal(limitationDeadline(lim.causeDate), "2026-12-10");
    assert.equal(lim.withinLimit, true);
    assert.equal(isDelayed(d), false);
    d.jurisdiction.filingDate = "2026-12-11";
    assert.equal(isDelayed(d), true);
  });

  it("warns, without blocking, on a notice sent more than 30 days after the return", () => {
    const d = dated();
    d.notices[0].dispatchDate = "2026-09-05";
    assert.equal(noticeDispatchLate(d, 0), true);
    assert.equal(noticeDispatchIssue(d, 0), undefined);
    d.notices[0].dispatchDate = "2026-08-31";
    assert.equal(noticeDispatchLate(d, 0), false);
    d.notices[0].dispatchDate = "2026-07-30";
    assert.match(noticeDispatchIssue(d, 0) ?? "", /before the cheque was returned/);
    assert.equal(noticeDispatchLate(d, 0), false);
  });

  it("measures the dispatch against any cheque returned before it", () => {
    const d = dated();
    d.cheques.push({ ...d.cheques[0], returnDate: "2026-09-01" });
    d.notices[0].dispatchDate = "2026-09-05";
    assert.equal(noticeDispatchIssue(d, 0), undefined);
    assert.equal(noticeDispatchLate(d, 0), false);
    d.notices[0].dispatchDate = "2026-07-30";
    assert.match(noticeDispatchIssue(d, 0) ?? "", /every cheque was returned/);
  });

  it("flags a delivery before the dispatch", () => {
    const d = dated();
    d.notices[0].deliveryDate = "2026-08-09";
    assert.match(noticeServiceIssue(d.notices[0]) ?? "", /before the notice was dispatched/);
  });

  it("refuses a typed cause date inside the 15-day payment window", () => {
    const d = dated();
    d.jurisdiction.causeDate = "2026-08-20";
    assert.match(limitationView(d).causeIssue ?? "", /Cannot be before/);
    assert.equal(sectionComplete(d, "jurisdiction"), false);
  });

  it("refuses a filing date before the cause of action", () => {
    const d = dated();
    d.jurisdiction.filingDate = "2026-08-25";
    const lim = limitationView(d);
    assert.match(lim.filingIssue ?? "", /can only be filed once/);
    assert.equal(lim.elapsed, null);
  });

  it("asks for condonation past one calendar month, and the fee follows the derived dates", () => {
    const d = dated();
    d.jurisdiction.deposited = "no";
    // Cause of action 30 Aug → due 30 Sep.
    d.jurisdiction.filingDate = "2026-10-09";
    const lim = limitationView(d);
    assert.equal(lim.overBy, 9);
    assert.equal(isDelayed(d), true);
    assert.equal(sectionComplete(d, "jurisdiction"), false);
    d.jurisdiction.condonationReason = "The complainant was abroad.";
    assert.equal(sectionComplete(d, "jurisdiction"), true);
  });

  it("counts the section complete from a derived cause date, not only a typed one", () => {
    const d = dated();
    d.jurisdiction.deposited = "no";
    assert.equal(sectionComplete(d, "jurisdiction"), true);
  });

  it("never counts from a notice served after the filing date, and names it", () => {
    const d = dated();
    d.notices[0].deliveryDate = "2026-09-15";
    const lim = limitationView(d);
    assert.equal(lim.causeDate, "");
    assert.equal(lim.filingIssue, undefined);
    assert.deepEqual(futureServedNotice(d), { index: 0, served: "2026-09-15" });
    assert.equal(sectionComplete(d, "jurisdiction"), false);
  });

  it("counts from an earlier notice when a later one is dated after filing", () => {
    const d = dated();
    d.notices.push({ ...d.notices[0], id: "n2", deliveryDate: "2026-09-15" });
    assert.equal(limitationView(d).causeDate, "2026-08-29");
    assert.deepEqual(futureServedNotice(d), { index: 1, served: "2026-09-15" });
  });
});

describe("the cheque's own validity — the first link of the chain", () => {
  it("is valid for presentation for three months from its date", () => {
    const c = createBlankDraft("draft-validity").cheques[0];
    c.dateOnCheque = "2026-05-15";
    assert.equal(chequeValidUntil(c), "2026-08-14");
    c.presentDate = "2026-08-14";
    assert.equal(chequePresentIssue(c), undefined);
    assert.equal(chequePresentedLate(c), undefined);
    c.presentDate = "2026-05-10";
    assert.match(chequePresentIssue(c) ?? "", /before the date on the cheque/);
    assert.equal(chequePresentedLate(c), undefined);
  });

  it("warns, never blocks, when presented after its validity (CHQ-11)", () => {
    const c = createBlankDraft("draft-validity-late").cheques[0];
    Object.assign(c, {
      chequeNumber: "000123",
      amount: "50000",
      ifsc: "SBIN0000001",
      bankName: "State Bank of India",
      bankBranch: "MG Road",
      accountNumber: "32104567890",
      dateOnCheque: "2026-05-15",
      presentDate: "2026-08-20",
      returnDate: "2026-08-22",
      returnReason: "funds-insufficient",
    });
    assert.equal(chequePresentIssue(c), undefined);
    assert.equal(
      chequePresentedLate(c),
      "Presented after the cheque's validity. It was valid for presentation until 14 August 2026, 3 months from its date. Check that S-138 still applies before filing.",
    );
    assert.equal(chequeFullyComplete(c, 0), true);
  });

  it("clamps to the month's end for a cheque dated on the 30th or 31st", () => {
    const c = createBlankDraft("draft-validity-end").cheques[0];
    c.dateOnCheque = "2026-11-30";
    assert.equal(chequeValidUntil(c), "2027-02-27");
  });
});

describe("limitationDeadline — one calendar month, as the backend counts it", () => {
  it("is the same date next month", () => {
    assert.equal(limitationDeadline("2026-08-29"), "2026-09-29");
    assert.equal(limitationDeadline("2026-01-01"), "2026-02-01");
  });

  it("is the last day of a shorter month", () => {
    assert.equal(limitationDeadline("2026-01-31"), "2026-02-28");
    assert.equal(limitationDeadline("2028-01-31"), "2028-02-29");
  });

  it("keeps a filing on the last day in time, and a month of 31 days is not cut to 30", () => {
    const d = createBlankDraft("d1");
    d.jurisdiction.causeDate = "2026-01-01";
    d.jurisdiction.filingDate = "2026-02-01";
    assert.equal(limitationView(d).withinLimit, true);
    assert.equal(isDelayed(d), false);
  });

  it("counts a filing after a short month's last day as late", () => {
    const d = createBlankDraft("d1");
    d.jurisdiction.causeDate = "2026-01-31";
    d.jurisdiction.filingDate = "2026-03-02";
    const lim = limitationView(d);
    assert.equal(lim.withinLimit, false);
    assert.equal(lim.overBy, 2);
    assert.equal(isDelayed(d), true);
  });
});

describe("dates of past events cannot be in the future (PRD v50.21)", () => {
  /** A day relative to today, in local time as the form counts it. */
  const day = (offset: number) => addDays(todayIso(), offset);

  it("accepts today and refuses tomorrow on the cheque's own date", () => {
    const d = createBlankDraft("draft-future");
    d.cheques[0].dateOnCheque = day(0);
    assert.equal(chequeDateIssue(d.cheques[0]), undefined);
    d.cheques[0].dateOnCheque = day(1);
    assert.equal(chequeDateIssue(d.cheques[0]), "Cannot be in the future.");
    assert.equal(
      chequeComplete({ ...d.cheques[0], amount: "1000", chequeNumber: "123456" }),
      false,
    );
  });

  it("refuses a future presentation or return date before checking their order", () => {
    const d = createBlankDraft("draft-future");
    d.cheques[0].dateOnCheque = day(-10);
    d.cheques[0].presentDate = day(2);
    d.cheques[0].returnDate = day(1);
    assert.equal(chequePresentIssue(d.cheques[0]), "Cannot be in the future.");
    assert.equal(chequeReturnIssue(d.cheques[0]), "Cannot be in the future.");
  });

  it("refuses a future dispatch, delivery or notice return date", () => {
    const d = createBlankDraft("draft-future");
    d.cheques[0].returnDate = day(-20);
    d.notices[0].dispatchDate = day(3);
    assert.equal(noticeDispatchIssue(d, 0), "Cannot be in the future.");
    d.notices[0].dispatchDate = day(-10);
    d.notices[0].delivered = "yes";
    d.notices[0].deliveryDate = day(1);
    assert.equal(noticeServiceIssue(d.notices[0]), "Cannot be in the future.");
    d.notices[0].delivered = "no";
    d.notices[0].returnDate = day(1);
    assert.equal(noticeServiceIssue(d.notices[0]), "Cannot be in the future.");
    d.notices[0].returnDate = day(0);
    assert.equal(noticeServiceIssue(d.notices[0]), undefined);
  });

  it("keeps a cheque with a future date from counting as complete", () => {
    const d = dated();
    const c = d.cheques[0];
    Object.assign(c, {
      dateOnCheque: day(5),
      amount: "50000",
      chequeNumber: "123456",
      ifsc: "SBIN0000001",
      bankName: "State Bank of India",
      bankBranch: "MG Road",
      accountNumber: "123456789012",
      presentDate: day(-30),
      returnDate: day(-25),
      returnReason: "funds-insufficient",
    });
    assert.equal(chequeFullyComplete(c, 0), false);
    c.dateOnCheque = day(-40);
    assert.equal(chequeFullyComplete(c, 0), true);
  });
});
