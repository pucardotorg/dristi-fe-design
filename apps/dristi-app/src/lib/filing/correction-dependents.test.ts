import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Defect } from "@/lib/tasks/types";
import { blankNotice, createBlankDraft } from "./blank";
import { isOpenedByFlaggedAnswer } from "./correction-dependents";

const flagged = (step: "demand-notice" | "jurisdiction", field: string): Defect => ({
  n: 1,
  note: "",
  target: { kind: "field", step, field, label: field, sectionLabel: "Case details" },
});

describe("fields opened by a flagged answer", () => {
  it("opens the return fields when 'delivered' is changed to no", () => {
    const draft = createBlankDraft("d-dep");
    draft.notices = [{ ...blankNotice(), delivered: "no" }];
    const defects = [flagged("demand-notice", "delivered")];
    for (const field of ["returnDate", "nonDeliveryReason"]) {
      assert.ok(isOpenedByFlaggedAnswer(defects, draft, "demand-notice", 0, field), field);
    }
    assert.ok(!isOpenedByFlaggedAnswer(defects, draft, "demand-notice", 0, "deliveryDate"));
  });

  it("opens the delivery fields when it is yes", () => {
    const draft = createBlankDraft("d-dep");
    draft.notices = [{ ...blankNotice(), delivered: "yes" }];
    const defects = [flagged("demand-notice", "delivered")];
    assert.ok(isOpenedByFlaggedAnswer(defects, draft, "demand-notice", 0, "deliveryDate"));
    assert.ok(!isOpenedByFlaggedAnswer(defects, draft, "demand-notice", 0, "returnDate"));
  });

  it("opens nothing when the parent is not flagged", () => {
    const draft = createBlankDraft("d-dep");
    draft.notices = [{ ...blankNotice(), delivered: "no" }];
    assert.ok(!isOpenedByFlaggedAnswer([], draft, "demand-notice", 0, "returnDate"));
  });

  it("opens the drawer's police station when 'deposited' is no", () => {
    const draft = createBlankDraft("d-dep");
    draft.jurisdiction = { ...draft.jurisdiction, deposited: "no" };
    const defects = [flagged("jurisdiction", "deposited")];
    assert.ok(isOpenedByFlaggedAnswer(defects, draft, "jurisdiction", 0, "drawerPolice"));
    assert.ok(!isOpenedByFlaggedAnswer(defects, draft, "jurisdiction", 0, "payeePolice"));
  });

  it("opens the other complaints' court and number when 'other pending' is yes", () => {
    const draft = createBlankDraft("d-dep");
    draft.jurisdiction = { ...draft.jurisdiction, otherPending: "yes" };
    const defects = [flagged("jurisdiction", "otherPending")];
    for (const field of ["otherCases.court", "otherCases.caseNumber"]) {
      assert.ok(isOpenedByFlaggedAnswer(defects, draft, "jurisdiction", 0, field), field);
    }
    draft.jurisdiction = { ...draft.jurisdiction, otherPending: "no" };
    assert.ok(!isOpenedByFlaggedAnswer(defects, draft, "jurisdiction", 0, "otherCases.court"));
  });
});
