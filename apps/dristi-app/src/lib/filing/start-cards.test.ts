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
import { documentChecklist } from "./document-checklist";
import { startCards } from "./start-cards";
import type { FilingDraft } from "./types";

function draftWith(change: (d: FilingDraft) => void = () => undefined): FilingDraft {
  const draft = createBlankDraft("draft-start");
  change(draft);
  syncIntakeCounts(draft);
  draft.documents = buildDocumentGroups(draft);
  return draft;
}

const shape = (draft: FilingDraft) =>
  startCards(documentChecklist(draft)).map((c) => [
    c.kind,
    "record" in c ? c.record : null,
    c.items.map((x) => x.shortName),
  ]);

describe("startCards — one card per record, in print order", () => {
  it("splits Case details into the cheque, the notice and the case's own papers", () => {
    const cards = shape(draftWith());
    assert.deepEqual(
      cards.map(([kind, record]) => [kind, record]),
      [
        ["cheque", 0],
        ["notice", 0],
        ["case", null],
        ["complainant", 0],
      ],
    );
    assert.deepEqual(cards[0][2], ["Cheque", "Cheque return memo"]);
    // The proof of debt is the case's, not the notice's.
    assert.ok((cards[2][2] as string[]).some((name) => /debt/i.test(name)));
    assert.ok(!(cards[1][2] as string[]).some((name) => /debt/i.test(name)));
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
        ["case", null],
        ["complainant", 0],
        ["complainant", 1],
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
    const caseCard = startCards(documentChecklist(draft)).find((c) => c.kind === "case");
    assert.equal(caseCard?.items.at(-1)?.name, "Bank statement");
  });
});
