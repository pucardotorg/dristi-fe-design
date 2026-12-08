import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { blankCheque, createBlankDraft } from "./blank";
import type { CaseDocumentRead, CaseRead, ParticipantRead } from "./data/cases-api";
import { applyCaseToDraft, sectionOf, type CaseReadContext } from "./draft-case-read";
import { chequeEvidenceInfo, returnMemoEvidenceInfo } from "./evidence";
import type { ChequeDetails, FilingDraft, StepId } from "./types";

const STANDARD = "<p>The standard affidavit.</p>";

const context: CaseReadContext = {
  profile: null,
  standardAffidavit: () => STANDARD,
  participantIdOf: () => undefined,
};

function caseOf(read: Partial<CaseRead>): CaseRead {
  return {
    participants: [],
    representations: [],
    poa_mandates: [],
    evidence: [],
    details: {},
    affidavit: null,
    ...read,
  };
}

function complainant(): ParticipantRead {
  return {
    case_participant_id: "p1",
    person_id: "person-1",
    institution_id: null,
    role: "COMPLAINANT",
    ordinal: 1,
    name_at_filing: "Asha Menon",
    gender_at_filing: "FEMALE",
    age_at_filing: 42,
    designation_at_filing: null,
    mobile_numbers: ["+919876543210"],
    email_addresses: [],
    addresses: [],
    institution: null,
    disability_status: null,
    permanent_address: null,
    is_party_in_person: false,
    resides_within_jurisdiction: null,
    contact_details_unknown_declared: false,
    party_in_person_affidavit: null,
    additional_details: {},
    updated_at: "2026-11-08T10:00:00Z",
  };
}

function cheque(): ChequeDetails {
  return {
    ...blankCheque(),
    dateOnCheque: "2026-06-01",
    amount: "50000",
    chequeNumber: "123456",
    returnReason: "funds-insufficient",
  };
}

function scan(id: string): CaseDocumentRead {
  return {
    case_document_id: id,
    document_type: "BOUNCED_CHEQUE",
    case_participant_id: null,
    case_evidence_id: null,
    file_name: "cheque.pdf",
    file_size: 2048,
    is_digital: false,
    display_name: null,
  };
}

/** A case with a complainant, a cheque with its scan, and the filer's own affidavit. */
function savedCase(): CaseRead {
  const typed = cheque();
  return caseOf({
    participants: [complainant()],
    evidence: [
      {
        case_evidence_id: "e-chq",
        case_document_id: "cd-1",
        evidence_type: "CHEQUE",
        ordinal: 1,
        evidence_info: chequeEvidenceInfo([typed], 0),
      },
      {
        case_evidence_id: "e-memo",
        case_document_id: null,
        evidence_type: "RETURN_MEMO",
        ordinal: 1,
        evidence_info: returnMemoEvidenceInfo(typed),
      },
    ],
    affidavit: "<p>My own words.</p>",
  });
}

describe("applyCaseToDraft", () => {
  it("fills a blank draft (another device) from every part of the case", () => {
    const draft = createBlankDraft("case-1");
    draft.caseId = "case-1";
    applyCaseToDraft(draft, savedCase(), [scan("cd-1")], context);

    assert.deepEqual(
      draft.complainants.map((c) => [c.name, c.caseParticipantIds]),
      [["Asha Menon", ["p1"]]],
    );
    assert.equal(draft.cheques.length, 1);
    assert.equal(draft.cheques[0].amount, "50000");
    assert.equal(draft.cheques[0].chequeEvidenceId, "e-chq");
    assert.equal(draft.affidavit, "<p>My own words.</p>");
    assert.equal(draft.affidavitProvided, true);
    const chequeSlot = draft.intake.cheques[0].slots.find((s) => s.docType === "cheque-front");
    assert.equal(chequeSlot?.caseDocumentId, "cd-1");
  });

  it("keeps an affidavit saved as the standard text following the case", () => {
    const draft = createBlankDraft("case-1");
    draft.caseId = "case-1";
    applyCaseToDraft(draft, caseOf({ affidavit: STANDARD }), [], context);
    assert.equal(draft.affidavit, "");
    assert.equal(draft.affidavitProvided, false);
  });

  it("leaves the step being edited as typed, and still catches up the rest", () => {
    const draft = createBlankDraft("case-1");
    draft.caseId = "case-1";
    draft.affidavit = "<p>Typed here, not saved yet.</p>";
    applyCaseToDraft(draft, savedCase(), [scan("cd-1")], {
      ...context,
      sections: (step) => step !== "affidavit",
    });
    assert.equal(draft.affidavit, "<p>Typed here, not saved yet.</p>");
    assert.equal(draft.cheques[0].amount, "50000");
    // The checklist is always caught up.
    const chequeSlot = draft.intake.cheques[0].slots.find((s) => s.docType === "cheque-front");
    assert.equal(chequeSlot?.caseDocumentId, "cd-1");
  });

  it("catches up the step on screen only while it still matches the last read", () => {
    const draft = createBlankDraft("case-1");
    draft.caseId = "case-1";
    applyCaseToDraft(draft, savedCase(), [], context);
    const lastRead = sectionOf(draft, "cheque");
    const untouched = (step: StepId, d: FilingDraft) => sectionOf(d, step) === lastRead;

    // Changed in another browser, nothing typed here: the case's copy is taken.
    const newer = savedCase();
    newer.evidence[0].evidence_info = { ...newer.evidence[0].evidence_info, amount: 75000 };
    const viewing = structuredClone(draft);
    applyCaseToDraft(viewing, newer, [], { ...context, sections: untouched });
    assert.equal(viewing.cheques[0].amount, "75000");

    // Typed here since the last read: left as typed.
    const typing = structuredClone(draft);
    typing.cheques[0].amount = "60000";
    applyCaseToDraft(typing, newer, [], { ...context, sections: untouched });
    assert.equal(typing.cheques[0].amount, "60000");
  });

  it("changes nothing on a draft already current with an empty case", () => {
    const draft = createBlankDraft("case-1");
    draft.caseId = "case-1";
    const before = structuredClone(draft);
    applyCaseToDraft(draft, caseOf({}), [], context);
    // A case with no affidavit only records that the standard text still applies.
    assert.deepEqual(draft, { ...before, affidavitProvided: false });
  });
});
