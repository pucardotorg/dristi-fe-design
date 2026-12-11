import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildDocumentGroups, createBlankDraft } from "./blank";
import type { CaseDocumentRead } from "./data/cases-api";
import { documentsFromCase, withoutCaseDocuments } from "./draft-documents";
import { findIntakeSlot } from "./selectors";
import type { CaseDocument, FilingDraft } from "./types";

const ref = (id: string) => ({
  id,
  name: `${id}.pdf`,
  size: 10,
  type: "application/pdf",
  ext: "PDF",
});

function doc(id: string, overrides: Partial<CaseDocumentRead> = {}): CaseDocumentRead {
  return {
    case_document_id: id,
    document_type: "OTHER_SUPPORTING_DOCUMENT",
    case_participant_id: null,
    case_evidence_id: null,
    file_name: `${id}.pdf`,
    file_size: 10,
    is_digital: null,
    display_name: null,
    ...overrides,
  };
}

function ownRow(id: string, extra: Partial<CaseDocument> = {}): CaseDocument {
  return {
    id,
    name: `Row ${id}`,
    required: false,
    file: null,
    quality: null,
    digital: false,
    custom: true,
    ...extra,
  };
}

/** A draft on case-1 with a cheque scan on the case and the list of documents built. */
function draftOnCase(): FilingDraft {
  const draft = createBlankDraft("d1");
  draft.caseId = "case-1";
  const cheque = findIntakeSlot(draft.intake, "c1f");
  assert.ok(cheque);
  Object.assign(cheque, { file: ref("scan"), caseDocumentId: "doc-scan" });
  draft.documents = buildDocumentGroups(draft);
  return draft;
}

const caseGroup = (draft: Pick<FilingDraft, "documents">) =>
  draft.documents.find((g) => g.id === "case");

describe("withoutCaseDocuments: this browser keeps no document information", () => {
  it("empties every slot and row of a draft with a case", () => {
    const stored = withoutCaseDocuments(draftOnCase());
    const cheque = findIntakeSlot(stored.intake, "c1f");
    assert.equal(cheque?.file, null);
    assert.equal(cheque?.caseDocumentId, undefined);
    assert.ok(caseGroup(stored)?.docs.every((d) => d.file === null && !d.caseDocumentId));
  });

  it("drops own rows on the case, and keeps one only typed here", () => {
    const draft = draftOnCase();
    caseGroup(draft)?.docs.push(
      ownRow("saved", { file: ref("ledger"), caseDocumentId: "doc-ledger" }),
      ownRow("typed"),
    );
    const own = caseGroup(withoutCaseDocuments(draft))?.docs.filter((d) => d.custom);
    assert.deepEqual(
      own?.map((d) => d.id),
      ["typed"],
    );
  });

  it("leaves a draft with no case as it is: it has nowhere else to keep them", () => {
    const draft = draftOnCase();
    draft.caseId = undefined;
    assert.equal(withoutCaseDocuments(draft), draft);
  });

  it("does not change the draft it was given", () => {
    const draft = draftOnCase();
    withoutCaseDocuments(draft);
    assert.equal(findIntakeSlot(draft.intake, "c1f")?.caseDocumentId, "doc-scan");
  });
});

describe("documentsFromCase: the list of documents from the case", () => {
  it("brings own rows back under Case details, named as the filer named them", () => {
    const draft = withoutCaseDocuments(draftOnCase());
    const groups = documentsFromCase(draft, [
      doc("doc-ledger", { display_name: "Ledger extract", is_digital: true }),
      doc("doc-unnamed"),
    ]);
    const own = caseGroup({ documents: groups })?.docs.filter((d) => d.custom);
    assert.deepEqual(
      own?.map((d) => [d.name, d.caseDocumentId, d.digital]),
      [
        ["Ledger extract", "doc-ledger", true],
        ["doc-unnamed.pdf", "doc-unnamed", false],
      ],
    );
  });

  it("adds no row for a document a checklist slot holds, and none twice", () => {
    const draft = draftOnCase();
    const other = doc("doc-scan");
    const once = documentsFromCase(draft, [other]);
    assert.ok(!caseGroup({ documents: once })?.docs.some((d) => d.custom));
    const twice = documentsFromCase({ ...draft, documents: documentsFromCase(draft, [doc("x")]) }, [
      doc("x"),
    ]);
    assert.equal(caseGroup({ documents: twice })?.docs.filter((d) => d.custom).length, 1);
  });

  it("takes a slot row's natively digital answer from its document on the case", () => {
    const draft = draftOnCase();
    const groups = documentsFromCase(draft, [
      doc("doc-scan", { document_type: "BOUNCED_CHEQUE", is_digital: true }),
    ]);
    const chequeRow = caseGroup({ documents: groups })?.docs.find((d) => d.intakeKey === "c1f");
    assert.equal(chequeRow?.digital, true);
  });

  it("drops an own row whose document the case no longer has, unless saved during the read", () => {
    const draft = draftOnCase();
    caseGroup(draft)?.docs.push(ownRow("old", { caseDocumentId: "doc-gone" }));
    assert.ok(!caseGroup({ documents: documentsFromCase(draft, []) })?.docs.some((d) => d.custom));
    const kept = documentsFromCase(draft, [], new Set());
    assert.ok(caseGroup({ documents: kept })?.docs.some((d) => d.id === "old"));
  });
});
