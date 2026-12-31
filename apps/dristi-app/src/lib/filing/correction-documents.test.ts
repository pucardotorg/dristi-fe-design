import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createBlankDraft } from "./blank";
import {
  caseDocumentFile,
  linkDocumentSlots,
  slotForFlaggedDocument,
} from "./correction-documents";
import type { CaseDocumentRead } from "./data/cases-api";
import { caseDocumentRefId } from "./files";
import { intakeSlots } from "./selectors";
import type { FilingDraft, IntakeDocType } from "./types";

function doc(over: Partial<CaseDocumentRead> & Pick<CaseDocumentRead, "caseDocumentId">) {
  return {
    documentType: "IDENTITY_PROOF",
    caseParticipantId: null,
    caseEvidenceId: null,
    fileName: "scan.pdf",
    fileSize: 1200,
    ...over,
  } satisfies CaseDocumentRead;
}

/** A draft hydrated far enough to have a saved complainant and demand notice. */
function savedDraft(): FilingDraft {
  const d = createBlankDraft("d-docs");
  d.complainants[0].caseParticipantIds = ["p-1"];
  d.notices[0].noticeEvidenceId = "ev-n";
  return d;
}

const slotOf = (draft: FilingDraft, docType: IntakeDocType) =>
  intakeSlots(draft.intake).find((s) => s.docType === docType);

describe("caseDocumentFile", () => {
  it("names the file and gives it an id that says the case holds it", () => {
    const file = caseDocumentFile(
      doc({ caseDocumentId: "d-1", fileName: "river.JPG", fileSize: 99 }),
    );
    assert.deepEqual(file, {
      id: caseDocumentRefId("d-1"),
      name: "river.JPG",
      size: 99,
      type: "image/jpeg",
      ext: "JPG",
    });
  });

  it("leaves the type empty for an extension it does not know", () => {
    assert.equal(caseDocumentFile(doc({ caseDocumentId: "d", fileName: "notes" })).type, "");
  });
});

describe("linkDocumentSlots", () => {
  it("puts a complainant's identity proof and vakalatnama on their slots", () => {
    const d = savedDraft();
    linkDocumentSlots(
      [
        doc({ caseDocumentId: "id-1", caseParticipantId: "p-1" }),
        doc({ caseDocumentId: "vak-1", documentType: "VAKALATNAMA", caseParticipantId: "p-1" }),
      ],
      d,
    );
    const idProof = slotOf(d, "id-proof");
    assert.equal(idProof?.caseDocumentId, "id-1");
    assert.equal(idProof?.file?.id, caseDocumentRefId("id-1"));
    // Recorded as linked, or the next party save would link it again.
    assert.equal(idProof?.linkedParticipantId, "p-1");
    assert.equal(slotOf(d, "vakalatnama")?.caseDocumentId, "vak-1");
  });

  it("puts a notice's papers on the notice they are linked to", () => {
    const d = savedDraft();
    linkDocumentSlots(
      [
        doc({
          caseDocumentId: "disp-1",
          documentType: "PROOF_OF_DISPATCH",
          caseEvidenceId: "ev-n",
        }),
        doc({
          caseDocumentId: "reply-1",
          documentType: "REPLY_TO_DEMAND_NOTICE",
          caseEvidenceId: "ev-n",
        }),
      ],
      d,
    );
    const dispatch = slotOf(d, "dispatch-proof");
    assert.equal(dispatch?.caseDocumentId, "disp-1");
    assert.equal(dispatch?.linkedEvidenceId, "ev-n");
    assert.equal(slotOf(d, "notice-reply")?.caseDocumentId, "reply-1");
    assert.equal(slotOf(d, "delivery-proof")?.caseDocumentId, undefined);
  });

  it("gives a scan its evidence row already pointed at its file", () => {
    const d = savedDraft();
    const front = slotOf(d, "cheque-front");
    assert.ok(front);
    front.caseDocumentId = "chq-1";
    linkDocumentSlots([doc({ caseDocumentId: "chq-1", documentType: "BOUNCED_CHEQUE" })], d);
    assert.equal(front.file?.id, caseDocumentRefId("chq-1"));
    assert.equal(front.linkedParticipantId, undefined);
  });

  it("leaves alone a document that belongs to nobody on this draft", () => {
    const d = savedDraft();
    linkDocumentSlots(
      [
        doc({ caseDocumentId: "x", caseParticipantId: "someone-else" }),
        doc({ caseDocumentId: "y", documentType: "PROOF_OF_DISPATCH", caseEvidenceId: "ev-other" }),
      ],
      d,
    );
    assert.equal(slotOf(d, "id-proof")?.caseDocumentId, undefined);
    assert.equal(slotOf(d, "dispatch-proof")?.caseDocumentId, undefined);
  });
});

describe("slotForFlaggedDocument", () => {
  it("finds the slot holding the flagged document", () => {
    const d = savedDraft();
    linkDocumentSlots([doc({ caseDocumentId: "id-1", caseParticipantId: "p-1" })], d);
    assert.equal(slotForFlaggedDocument(d, "id-1")?.docType, "id-proof");
    assert.equal(slotForFlaggedDocument(d, "nope"), undefined);
  });

  it("still finds it once it has been replaced, by what the flag pointed at", () => {
    const d = savedDraft();
    linkDocumentSlots([doc({ caseDocumentId: "id-1", caseParticipantId: "p-1" })], d);
    const slot = slotOf(d, "id-proof");
    assert.ok(slot);
    // The case now holds the replacement; the flag still names the document scrutiny saw.
    slot.caseDocumentId = "id-2";
    slot.correctionReplacement = { flaggedDocumentId: "id-1", fileId: "local-1" };
    assert.equal(slotForFlaggedDocument(d, "id-1"), slot);
    assert.equal(slotForFlaggedDocument(d, "id-2"), slot);
  });

  it("finds a replaced document from the case's own record when the browser's copy is gone", () => {
    const d = savedDraft();
    // A draft rebuilt from the case: the slot holds the replacement and nothing says it replaced id-1.
    linkDocumentSlots([doc({ caseDocumentId: "id-2", caseParticipantId: "p-1" })], d);
    const slot = slotOf(d, "id-proof");
    assert.ok(slot);
    assert.equal(slotForFlaggedDocument(d, "id-1"), undefined);
    assert.equal(slotForFlaggedDocument(d, "id-1", "id-2"), slot);
    assert.equal(slotForFlaggedDocument(d, "id-1", null), undefined);
  });
});
