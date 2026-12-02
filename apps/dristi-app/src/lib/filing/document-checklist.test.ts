import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  blankCheque,
  blankComplainant,
  buildDocumentGroups,
  createBlankDraft,
  syncIntakeCounts,
  uid,
} from "./blank";
import {
  checklistProgress,
  documentChecklist,
  missingDocuments,
  sectionDocuments,
  sectionRecords,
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
  it("lists Case details, then each complainant, each with its own other documents", () => {
    const draft = draftWith((d) => {
      d.complainants[0].pip = "no";
      d.complainants[0].poa = "yes";
    });
    const custom = (name: string) => ({
      id: uid("doc"),
      name,
      required: false,
      file: null,
      quality: null,
      digital: false,
      custom: true,
    });
    draft.documents[0].docs.push(custom("Bank statement"));
    draft.documents[1].docs.push(custom("Board resolution"));
    const groups = documentChecklist(draft);
    assert.deepEqual(
      groups.map((g) => [g.id, g.kind, g.record, g.items.map((x) => x.name)]),
      [
        [
          "case",
          "case",
          undefined,
          [
            "Cheque",
            "Cheque return memo",
            "Legal demand notice",
            "Proof of dispatch of demand notice",
            "Proof of delivery of demand notice (AD card or tracking report)",
            "Proof of debt / liability",
            "Bank statement",
          ],
        ],
        [
          "complainant-1",
          "complainant",
          0,
          [
            "ID card",
            "Power of attorney authorisation",
            "ID card · PoA holder",
            "Vakalatnama",
            "Board resolution",
          ],
        ],
      ],
    );
  });

  it("puts each cheque's memo after it, and each notice's proofs after it", () => {
    const draft = draftWith((d) => {
      d.cheques.push(blankCheque());
    });
    const [caseGroup] = documentChecklist(draft);
    assert.deepEqual(
      caseGroup.items.slice(0, 4).map((x) => x.name),
      ["Cheque 1", "Cheque return memo 1", "Cheque 2", "Cheque return memo 2"],
    );
  });

  it("gives every complainant a group of their own", () => {
    const draft = draftWith((d) => {
      d.complainants.push(blankComplainant());
    });
    const groups = documentChecklist(draft);
    assert.deepEqual(
      groups.map((g) => [g.id, g.record]),
      [
        ["case", undefined],
        ["complainant-1", 0],
        ["complainant-2", 1],
      ],
    );
  });

  it("keeps the old intake screen's hint on each slot", () => {
    const [caseGroup] = documentChecklist(draftWith());
    assert.equal(caseGroup.items[0].hint, "The bounced cheque, front side. A photo or scan.");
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

describe("sectionRecords — all of a section's documents, by record", () => {
  it("gives the Cheque section every cheque's documents, cheque by cheque", () => {
    const draft = draftWith((d) => {
      d.cheques.push(blankCheque());
    });
    const records = sectionRecords(documentChecklist(draft), "cheque");
    assert.deepEqual(
      records.map((r) => [r.record, r.items.map((x) => x.name)]),
      [
        [0, ["Cheque 1", "Cheque return memo 1"]],
        [1, ["Cheque 2", "Cheque return memo 2"]],
      ],
    );
  });

  it("reads each cheque's own file, never another cheque's", () => {
    const draft = draftWith((d) => {
      d.cheques.push(blankCheque());
    });
    draft.intake.cheques[0].slots[0].file = { ...FILE, id: "one", name: "cheque-1.jpg" };
    draft.intake.cheques[1].slots[0].file = { ...FILE, id: "two", name: "cheque-2.jpg" };
    draft.documents = buildDocumentGroups(draft);
    const [first, second] = sectionRecords(documentChecklist(draft), "cheque");
    assert.equal(first.items[0].file?.name, "cheque-1.jpg");
    assert.equal(second.items[0].file?.name, "cheque-2.jpg");
    assert.equal(second.items[1].file, null);
  });

  it("puts the case's proof of debt after the notices", () => {
    const records = sectionRecords(documentChecklist(draftWith()), "demand-notice");
    assert.deepEqual(
      records.map((r) => r.record),
      [0, undefined],
    );
    assert.deepEqual(
      records[1].items.map((x) => x.name),
      ["Proof of debt / liability"],
    );
  });

  it("groups the Advocate section's Vakalatnamas by complainant", () => {
    const draft = draftWith((d) => {
      d.complainants[0].pip = "no";
      d.complainants.push(blankComplainant());
      d.complainants[1].pip = "no";
    });
    const records = sectionRecords(documentChecklist(draft), "advocate");
    assert.deepEqual(
      records.map((r) => [r.record, r.items.map((x) => x.name)]),
      [
        [0, ["Vakalatnama · Complainant 1"]],
        [1, ["Vakalatnama · Complainant 2"]],
      ],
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
