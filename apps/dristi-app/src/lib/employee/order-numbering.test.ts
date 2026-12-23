import { describe, it } from "node:test";
import assert from "node:assert/strict";

import type { CaseNumbering } from "@/lib/cases/numbering";

import { caseOfOrderKey, caseOrderHref, caseOrderKey, numberingCaseOf } from "./case-order";
import { createItemBlock, setItemValue, type ComposerContext } from "./order-composer";
import { casePeopleFor } from "./case-people";
import {
  documentIds,
  documentsToMark,
  exhibitSeriesFor,
  markedDocuments,
  numberChanges,
  numberedDocuments,
  numberingHolds,
  numberingReason,
  numberingSteps,
  partyOptions,
  type NumberingContext,
} from "./order-numbering";

const numbering: CaseNumbering = {
  exhibits: { cheque: "Ext.P1" },
  witnesses: { sunil: "PW1" },
  given: ["Ext.P1", "PW1"],
  orders: {},
};
const context: NumberingContext = {
  court: "kerala",
  numbering,
  documents: [
    { id: "cheque", name: "Cheque", category: "original-filing" },
    { id: "memo", name: "Return memo", category: "original-filing" },
    { id: "notice", name: "Demand notice", category: "original-filing" },
  ],
  parties: [
    { id: "sunil", name: "Sunil", role: "Complainant" },
    { id: "anand", name: "Anand", role: "Accused" },
  ],
  holds: [],
};
const composer: ComposerContext = {
  ...casePeopleFor({
    caseNumber: "ST/900/2026",
    parties: { complainant: "Sunil", accused: "Anand" },
    counsel: [],
  }),
  numbering: context,
};

describe("order items that give numbers", () => {
  it("keeps the documents in the order they were arranged (EVM-14)", () => {
    const block = createItemBlock("mark-evidence", composer, {
      values: { documents: "notice,memo", sequence: "Ext.P" },
    });
    assert.deepEqual(numberingSteps([block]), [
      {
        kind: "mark-evidence",
        itemId: block.id,
        documentIds: ["notice", "memo"],
        sequence: "Ext.P",
      },
    ]);
    assert.deepEqual(numberedDocuments([block]), ["notice", "memo"]);
    assert.deepEqual(documentIds(""), []);
  });

  it("offers only documents without a number, and to change only those with one", () => {
    assert.deepEqual(
      documentsToMark(context).map((document) => document.id),
      ["memo", "notice"],
    );
    assert.deepEqual(
      markedDocuments(context).map((document) => document.number),
      ["Ext.P1"],
    );
  });

  it("lists exhibits in the state's order of series, then by number", () => {
    const exhibits = { cheque: "Ext.C1", memo: "Ext.P10", notice: "Ext.P2" };
    assert.deepEqual(
      markedDocuments({ ...context, numbering: { ...numbering, exhibits } }).map(
        (document) => document.number,
      ),
      ["Ext.P2", "Ext.P10", "Ext.C1"],
    );
  });

  it("holds what an order not yet triggered asks for, against every other item", () => {
    const block = createItemBlock("mark-evidence", composer, {
      values: { documents: "memo", sequence: "Ext.P" },
    });
    const held = { ...context, holds: numberingHolds([{ key: "case:c-1", blocks: [block] }]) };
    assert.deepEqual(
      documentsToMark(held).map((document) => document.id),
      ["notice"],
    );
    assert.ok(documentsToMark(held, block.id).some((document) => document.id === "memo"));
  });

  it("won't change a witness number an exhibit is built on (EVM-24)", () => {
    const punjab: NumberingContext = {
      ...context,
      court: "punjab-haryana",
      numbering: { exhibits: {}, witnesses: { sunil: "CW1" }, given: ["CW1"], orders: {} },
    };
    assert.equal(partyOptions(punjab, true)[0].blocked, undefined);
    const built = {
      ...punjab,
      numbering: { ...numbering, exhibits: { memo: "CW1/1" }, witnesses: { sunil: "CW1" } },
    };
    assert.equal(partyOptions(built, true)[0].blocked, "exhibits");
  });

  it("drops the series when the change is to unmark", () => {
    let block = createItemBlock("change-exhibit", composer, {
      values: { document: "cheque", change: "renumber", sequence: "Ext.D" },
    });
    block = setItemValue(block, "change", "unmark", composer);
    assert.equal(block.values.sequence ?? "", "");
    assert.deepEqual(numberingSteps([block]), [
      { kind: "unmark-exhibit", itemId: block.id, documentId: "cheque" },
    ]);
  });

  it("offers only unmarking where a state has one series", () => {
    assert.deepEqual(numberChanges(context, "change-exhibit", "cheque"), ["unmark", "renumber"]);
    assert.deepEqual(
      numberChanges(
        {
          ...context,
          court: "gujarat",
          numbering: { ...numbering, exhibits: { cheque: "E1" }, given: ["E1"] },
        },
        "change-exhibit",
        "cheque",
      ),
      ["unmark"],
    );
  });

  it("says why an item can't be added", () => {
    assert.equal(numberingReason("mark-evidence", context), null);
    assert.equal(numberingReason("bail", context), null);
    assert.equal(
      numberingReason("mark-evidence", { ...context, numbering: undefined }),
      "orderNumbering_couldNotRead",
    );
    assert.equal(
      numberingReason("mark-evidence", { ...context, notConnected: true }),
      "orderNumbering_notConnectedYet",
    );
  });
});

describe("a case's own orders", () => {
  it("names its case and round in its key", () => {
    assert.deepEqual(caseOfOrderKey(caseOrderKey("c-1001", 2)), { caseId: "c-1001", round: 2 });
    assert.deepEqual(caseOfOrderKey("case:c-1001"), { caseId: "c-1001", round: 1 });
    assert.equal(caseOfOrderKey("application:a-1"), null);
    assert.equal(caseOrderHref("c-1001", 2), "/employee/cases/c-1001/order?round=2");
  });

  it("finds the case an order's numbers are given on", () => {
    assert.equal(numberingCaseOf("case:c-1#3", "ST/1/2026", []), "c-1");
    assert.equal(numberingCaseOf("h-1", "ST/1/2026", []), "ST/1/2026");
  });
});
