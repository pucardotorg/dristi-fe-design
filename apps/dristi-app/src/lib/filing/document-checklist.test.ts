import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { blankCheque, buildDocumentGroups, createBlankDraft, syncIntakeCounts, uid } from "./blank";
import {
  checklistProgress,
  documentChecklist,
  missingDocuments,
  sectionDocuments,
} from "./document-checklist";
import type { FilingDraft } from "./types";

const FILE = { id: "f", name: "x.pdf", size: 1, type: "application/pdf", ext: "PDF" };

function draftWith(change: (d: FilingDraft) => void = () => undefined): FilingDraft {
  const draft = createBlankDraft("draft-checklist");
  change(draft);
  syncIntakeCounts(draft);
  draft.documents = buildDocumentGroups(draft);
  return draft;
}

describe("documentChecklist — the court's print order", () => {
  it("groups cheques, the notice and debt, complainants, then other documents", () => {
    const draft = draftWith((d) => {
      d.complainants[0].pip = "no";
    });
    draft.documents[0].docs.push({
      id: uid("doc"),
      name: "Bank statement",
      required: false,
      file: null,
      quality: null,
      digital: false,
      custom: true,
    });
    const groups = documentChecklist(draft);
    assert.deepEqual(
      groups.map((g) => [g.id, g.items.map((x) => x.name)]),
      [
        ["cheques", ["Cheque", "Cheque return memo"]],
        [
          "notices",
          [
            "Legal demand notice",
            "Proof of dispatch of demand notice",
            "Proof of delivery of demand notice (AD card or tracking report)",
            "Proof of debt / liability",
          ],
        ],
        ["complainants", ["ID card", "Vakalatnama"]],
        ["other", ["Bank statement"]],
      ],
    );
  });

  it("keeps the old intake screen's hint on each slot", () => {
    const [cheques] = documentChecklist(draftWith());
    assert.equal(cheques.items[0].hint, "The bounced cheque, front side. A photo or scan.");
  });

  it("reads a slot's file, and warns on a poor one", () => {
    const draft = draftWith();
    const slot = draft.intake.cheques[0].slots[0];
    slot.file = FILE;
    slot.poor = true;
    draft.documents = buildDocumentGroups(draft);
    const cheque = documentChecklist(draft)[0].items[0];
    assert.deepEqual(cheque.file, FILE);
    assert.equal(cheque.quality, "bad");
    assert.deepEqual(cheque.target, { kind: "slot", key: slot.key });
  });
});

describe("sectionDocuments — a section's own documents", () => {
  it("gives the Cheque section only the cheque on screen", () => {
    const draft = draftWith((d) => {
      d.cheques.push(blankCheque());
    });
    const names = sectionDocuments(documentChecklist(draft), "cheque", 1).map((x) => x.name);
    assert.deepEqual(names, ["Cheque 2", "Cheque return memo 2"]);
  });

  it("offers the proof of debt with every notice", () => {
    const groups = documentChecklist(draftWith());
    const names = sectionDocuments(groups, "demand-notice", 0).map((x) => x.name);
    assert.ok(names.includes("Proof of debt / liability"));
  });

  it("gives the Advocate section the Vakalatnama", () => {
    const groups = documentChecklist(draftWith((d) => (d.complainants[0].pip = "no")));
    assert.deepEqual(
      sectionDocuments(groups, "advocate").map((x) => x.name),
      ["Vakalatnama"],
    );
  });
});

describe("the one count", () => {
  it("counts required documents in place, of those required", () => {
    const draft = draftWith((d) => (d.complainants[0].pip = "no"));
    draft.intake.cheques[0].slots[0].file = FILE;
    draft.documents = buildDocumentGroups(draft);
    assert.deepEqual(checklistProgress(draft), { done: 1, total: 6 });
    assert.deepEqual(
      missingDocuments(documentChecklist(draft)).map((x) => x.name),
      [
        "Cheque return memo",
        "Legal demand notice",
        "Proof of dispatch of demand notice",
        "ID card",
        "Vakalatnama",
      ],
    );
  });
});
