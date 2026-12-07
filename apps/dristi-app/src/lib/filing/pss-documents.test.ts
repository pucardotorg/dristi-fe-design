import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  blankDebit,
  buildDocumentGroups,
  createBlankDraft,
  intakeChequeGroup,
  intakeSupporting,
  migrateDraft,
  removeCaseRecord,
  syncIntakeCounts,
} from "./blank";
import { caseUploadFor } from "./case-documents";
import type { FilingDraft, StoredFileRef } from "./types";

const FILE: StoredFileRef = {
  id: "f1",
  name: "scan.pdf",
  size: 1200,
  type: "application/pdf",
  ext: "PDF",
};

function names(draft: FilingDraft, group = "case"): string[] {
  const docs = buildDocumentGroups(draft).find((g) => g.id === group)?.docs ?? [];
  return docs.map((d) => `${d.name}${d.required ? " *" : ""}`);
}

/** A PSS Act draft whose mandate is filed with the complaint. */
function pssDraft(): FilingDraft {
  const draft = createBlankDraft("d1", null, "pss25");
  draft.mandate.filed = "yes";
  // The store rebuilds the list on every change; a test changing the draft directly does it here.
  draft.documents = buildDocumentGroups(draft);
  return draft;
}

describe("a PSS Act draft's list of documents (brief §8)", () => {
  it("asks for the mandate, the return memo and the loan papers, never a cheque", () => {
    assert.deepEqual(names(pssDraft()), [
      "Debit mandate *",
      "Return memo *",
      "Demand notice *",
      "Proof of dispatch of demand notice (postal receipt) *",
      "Proof of delivery of demand notice (AD card)",
      "Reply to the demand notice",
      "Loan account statement",
      "Loan agreement or sanction letter",
    ]);
  });

  it("numbers one return memo per failed debit (DCM-P2)", () => {
    const draft = pssDraft();
    draft.debits.push(blankDebit());
    syncIntakeCounts(draft);
    assert.deepEqual(names(draft).slice(0, 3), [
      "Debit mandate *",
      "Return memo: failed debit 1 *",
      "Return memo: failed debit 2 *",
    ]);
  });

  it("lists the mandate only once it is filed, or a file is already there (DCM-P1)", () => {
    const draft = pssDraft();
    draft.mandate.filed = "";
    assert.equal(names(draft)[0], "Return memo *");
    draft.mandate.filed = "no";
    assert.equal(names(draft)[0], "Return memo *");
    const slot = draft.intake.supporting.find((s) => s.docType === "debit-mandate");
    assert.ok(slot);
    slot.file = FILE;
    assert.equal(names(draft)[0], "Debit mandate");
  });

  it("asks an institution complainant for the representative's authority (DCM-P3)", () => {
    const draft = pssDraft();
    assert.deepEqual(names(draft, "complainant-1"), [
      "Identity proof: complainant *",
      "Power of attorney",
      "Vakalatnama *",
    ]);
    draft.complainants[0].type = "institution";
    assert.deepEqual(names(draft, "complainant-1"), [
      "Identity proof: complainant *",
      "Power of attorney",
      "Authority of the representative *",
      "Vakalatnama *",
    ]);
  });

  it("leaves a Section 138 draft's list as it was", () => {
    const draft = createBlankDraft("d2");
    draft.complainants[0].type = "institution";
    assert.deepEqual(names(draft).slice(0, 2), ["Cheque *", "Cheque return memo *"]);
    assert.ok(!names(draft).some((n) => n.startsWith("Debit mandate") || n.startsWith("Loan")));
    assert.ok(!names(draft, "complainant-1").some((n) => n.startsWith("Authority")));
  });
});

describe("a PSS Act draft's failed debits and their upload groups", () => {
  it("keeps one group per debit, and removes both together", () => {
    const draft = pssDraft();
    draft.debits.push(blankDebit());
    syncIntakeCounts(draft);
    assert.equal(draft.intake.cheques.length, 2);
    const second = draft.debits[1].id;
    removeCaseRecord(draft, "cheque", 0);
    assert.deepEqual(
      draft.debits.map((d) => d.id),
      [second],
    );
    assert.equal(draft.intake.cheques.length, 1);
    // The unused cheque is left alone.
    assert.equal(draft.cheques.length, 1);
  });
});

describe("saving a PSS Act document to the case", () => {
  it("names the mandate, which the backend has no type for", () => {
    const draft = pssDraft();
    const mandate = draft.intake.supporting.find((s) => s.docType === "debit-mandate");
    const loan = draft.intake.supporting.find((s) => s.docType === "loan-statement");
    assert.ok(mandate && loan);
    assert.deepEqual(caseUploadFor(draft, { kind: "slot", key: mandate.key }), {
      documentType: "OTHER_SUPPORTING_DOCUMENT",
      meta: { isDigital: false, displayName: "Debit mandate" },
    });
    assert.equal(
      caseUploadFor(draft, { kind: "slot", key: loan.key })?.documentType,
      "PROOF_OF_DEBT",
    );
  });
});

describe("a PSS Act draft started before its documents were built", () => {
  function oldPssDraft(): FilingDraft {
    const draft = pssDraft();
    draft.intake.cheques = [intakeChequeGroup(1)];
    draft.intake.supporting = intakeSupporting();
    draft.intake.parties[0].slots = draft.intake.parties[0].slots.filter(
      (s) => s.docType !== "representative-authority",
    );
    draft.documents = buildDocumentGroups(draft);
    return draft;
  }

  it("gets the PSS Act slots in place of the cheque's", () => {
    const draft = migrateDraft(oldPssDraft());
    assert.deepEqual(
      draft.intake.cheques[0].slots.map((s) => `${s.docType}:${s.label}`),
      ["return-memo:Return memo"],
    );
    assert.deepEqual(
      draft.intake.supporting.map((s) => s.docType),
      ["debit-mandate", "loan-statement", "loan-agreement"],
    );
    assert.ok(draft.intake.parties[0].slots.some((s) => s.docType === "representative-authority"));
    assert.equal(draft.documents[0].docs[0].name, "Debit mandate");
  });

  it("keeps a slot that already holds a file", () => {
    const old = oldPssDraft();
    old.intake.cheques[0].slots[0].file = FILE;
    old.intake.supporting[0].file = FILE;
    const draft = migrateDraft(old);
    assert.equal(draft.intake.cheques[0].slots[0].docType, "cheque-front");
    assert.ok(draft.intake.supporting.some((s) => s.docType === "supporting"));
  });

  it("leaves a Section 138 draft alone", () => {
    const draft = migrateDraft(createBlankDraft("d3"));
    assert.deepEqual(
      draft.intake.cheques[0].slots.map((s) => s.docType),
      ["cheque-front", "return-memo"],
    );
  });
});
