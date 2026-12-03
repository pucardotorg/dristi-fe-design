import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  blankCheque,
  blankComplainant,
  blankNotice,
  buildDocumentGroups,
  createBlankDraft,
  syncIntakeCounts,
  uid,
} from "./blank";
import { startCards, startChecklist } from "./start-cards";
import type { FilingDraft } from "./types";

function draftWith(change: (d: FilingDraft) => void = () => undefined): FilingDraft {
  const draft = createBlankDraft("draft-start");
  change(draft);
  syncIntakeCounts(draft);
  draft.documents = buildDocumentGroups(draft);
  return draft;
}

const shape = (draft: FilingDraft) =>
  startCards(startChecklist(draft)).map((c) => [
    c.kind,
    "record" in c ? c.record : null,
    c.items.map((x) => x.shortName),
  ]);

describe("startCards — one card per record, in main's order", () => {
  it("puts the cheque, the notice and the complainant first, the case's own papers last", () => {
    const cards = shape(draftWith());
    assert.deepEqual(
      cards.map(([kind, record]) => [kind, record]),
      [
        ["cheque", 0],
        ["notice", 0],
        ["complainant", 0],
        ["case", null],
      ],
    );
    assert.deepEqual(cards[0][2], ["Cheque", "Cheque return memo"]);
    // The proof of debt is the case's, not the notice's.
    assert.ok((cards[3][2] as string[]).some((name) => /debt/i.test(name)));
    assert.ok(!(cards[1][2] as string[]).some((name) => /debt/i.test(name)));
  });

  it("offers the reply, the power of attorney and the PoA holder's ID before they are asked for", () => {
    const cards = shape(draftWith());
    assert.ok((cards[1][2] as string[]).includes("Reply to the demand notice"));
    assert.deepEqual(cards[2][2], [
      "ID card",
      "Power of attorney authorisation",
      "ID card · PoA holder",
      "Vakalatnama",
    ]);
    const items = startCards(startChecklist(draftWith())).flatMap((c) => c.items);
    const optional = (name: string) => items.find((x) => x.shortName === name)?.required === false;
    assert.ok(optional("Reply to the demand notice"));
    assert.ok(optional("Power of attorney authorisation"));
    assert.ok(optional("ID card · PoA holder"));
  });

  it("gives an offered row the same id on every render", () => {
    const draft = draftWith();
    const ids = () => startChecklist(draft).flatMap((g) => g.items.map((x) => x.id));
    assert.deepEqual(ids(), ids());
  });

  it("gives every added cheque, notice and complainant a card of its own", () => {
    const draft = draftWith((d) => {
      d.cheques.push(blankCheque());
      d.notices.push(blankNotice());
      d.complainants.push(blankComplainant());
    });
    assert.deepEqual(
      shape(draft).map(([kind, record]) => [kind, record]),
      [
        ["cheque", 0],
        ["cheque", 1],
        ["notice", 0],
        ["notice", 1],
        ["complainant", 0],
        ["complainant", 1],
        ["case", null],
      ],
    );
  });

  it("keeps a case's other document on the case card", () => {
    const draft = draftWith();
    draft.documents[0].docs.push({
      id: uid("doc"),
      name: "Bank statement",
      required: false,
      file: null,
      quality: null,
      digital: false,
      custom: true,
    });
    const caseCard = startCards(startChecklist(draft)).find((c) => c.kind === "case");
    assert.equal(caseCard?.items.at(-1)?.name, "Bank statement");
  });
});
