import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { openingExhibits } from "./case-file-format";
import {
  applyNumbering,
  changesOffered,
  exhibitSequencesNow,
  openingNumbering,
  openingWitnessNumbers,
  type CaseNumbering,
} from "./numbering";

const kerala = () => openingNumbering({ cheque: "Ext.P1", memo: "Ext.P2" }, { w1: "PW1" });
const mark = (itemId: string, documentIds: string[], sequence: string) =>
  ({ kind: "mark-evidence", itemId, documentIds, sequence }) as const;

describe("numbers given by order (evidence-marking.md)", () => {
  it("numbers documents in the order arranged, after the last given (EVM-03, EVM-14)", () => {
    const next = applyNumbering("kerala", kerala(), "o1", [mark("i1", ["b", "a"], "Ext.P")]);
    assert.equal(next.exhibits.b, "Ext.P3");
    assert.equal(next.exhibits.a, "Ext.P4");
    assert.deepEqual(next.orders.o1.i1, [
      { subjectId: "b", number: "Ext.P3" },
      { subjectId: "a", number: "Ext.P4" },
    ]);
  });

  it("applies an order once", () => {
    const steps = [mark("i1", ["a"], "Ext.P")];
    const once = applyNumbering("kerala", kerala(), "o1", steps);
    assert.equal(applyNumbering("kerala", once, "o1", steps), once);
  });

  it("never gives a number again after unmarking (EVM-11, EVM-13)", () => {
    const off = applyNumbering("kerala", kerala(), "o1", [
      { kind: "unmark-exhibit", itemId: "i1", documentId: "memo" },
    ]);
    assert.equal(off.exhibits.memo, undefined);
    const on = applyNumbering("kerala", off, "o2", [mark("i2", ["memo"], "Ext.P")]);
    assert.equal(on.exhibits.memo, "Ext.P3");
  });

  it("renumbers into another sequence only, and keeps what the number was", () => {
    const next = applyNumbering("kerala", kerala(), "o1", [
      { kind: "renumber-exhibit", itemId: "i1", documentId: "memo", sequence: "Ext.D" },
      { kind: "renumber-exhibit", itemId: "i2", documentId: "cheque", sequence: "Ext.P" },
    ]);
    assert.equal(next.exhibits.memo, "Ext.D1");
    assert.deepEqual(next.orders.o1.i1, [{ subjectId: "memo", number: "Ext.D1", was: "Ext.P2" }]);
    assert.equal(next.exhibits.cheque, "Ext.P1");
  });

  it("leaves a document that already has a number as it is", () => {
    const next = applyNumbering("kerala", kerala(), "o1", [mark("i1", ["memo", "a"], "Ext.D")]);
    assert.equal(next.exhibits.memo, "Ext.P2");
    assert.equal(next.exhibits.a, "Ext.D1");
  });

  it("offers a witness's exhibit sequence once they have a number (EVM-10, EVM-23)", () => {
    const empty = openingNumbering({}, {});
    const ids = (numbering: CaseNumbering) =>
      exhibitSequencesNow("punjab-haryana", numbering).map((series) => series.id);
    assert.deepEqual(ids(empty), ["E"]);
    const next = applyNumbering("punjab-haryana", empty, "o1", [
      { kind: "mark-witness", itemId: "i1", partyId: "w1", sequence: "CW" },
    ]);
    assert.deepEqual(ids(next), ["E", "CW1"]);
    const marked = applyNumbering("punjab-haryana", next, "o2", [mark("i2", ["a"], "CW1")]);
    assert.equal(marked.exhibits.a, "CW1/1");
  });

  it("keeps a witness number while a document is numbered through it (EVM-24)", () => {
    const start = openingNumbering({ a: "CW1/1" }, { w1: "CW1" });
    const unmark = { kind: "unmark-witness", itemId: "w", partyId: "w1" } as const;
    const held = applyNumbering("punjab-haryana", start, "o1", [unmark]);
    assert.equal(held.witnesses.w1, "CW1");
    const freed = applyNumbering("punjab-haryana", start, "o1", [
      { kind: "unmark-exhibit", itemId: "e", documentId: "a" },
      unmark,
    ]);
    assert.equal(freed.witnesses.w1, undefined);
    const again = applyNumbering("punjab-haryana", freed, "o2", [
      { kind: "mark-witness", itemId: "i", partyId: "w1", sequence: "CW" },
    ]);
    assert.equal(again.witnesses.w1, "CW2");
  });

  it("offers renumbering only where there is another sequence to move to", () => {
    assert.deepEqual(changesOffered("gujarat", "exhibits", 0), ["unmark"]);
    assert.deepEqual(changesOffered("kerala", "exhibits", 3), ["unmark", "renumber"]);
  });

  it("opens the sample case in each state's own sequences", () => {
    const people = [
      { id: "p", side: "complainant", numberIndex: 1 },
      { id: "d", side: "accused", numberIndex: 1 },
      { id: "c", side: "neither", numberIndex: 1 },
      { id: "x", side: "accused" },
    ];
    assert.deepEqual(openingWitnessNumbers("kerala", people), { p: "PW1", d: "DW1", c: "CW1" });
    assert.deepEqual(openingWitnessNumbers("gujarat", people), { p: "W1", d: "W2", c: "W3" });
    assert.deepEqual(openingWitnessNumbers("punjab-haryana", people), { p: "CW1", d: "DW1" });
    assert.equal(openingExhibits("gujarat")["cash-receipt"], "E7");
  });
});
