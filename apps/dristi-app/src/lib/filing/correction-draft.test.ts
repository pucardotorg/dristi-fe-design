import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { blankAccused, createBlankDraft } from "./blank";
import {
  CORRECTION_HYDRATION_VERSION,
  answeredCorrections,
  buildCorrectionDefects,
  hydrateCorrectionDraft,
  isCorrectionDraft,
  recordCorrectionBaselines,
} from "./correction-draft";
import type { CaseRead } from "./data/cases-api";
import type { Corrections, CorrectionDefect } from "./data/repository";
import { caseDocumentRefId } from "./files";
import { chequeSourceSlot, intakeSlots, noticeSourceSlot } from "./selectors";

function defect(over: Partial<CorrectionDefect>): CorrectionDefect {
  return {
    id: "x",
    ref: "",
    kind: "field",
    label: "L",
    section: "S",
    reason: null,
    note: "",
    answer: null,
    ...over,
  };
}

function corrections(over: Partial<Corrections> = {}): Corrections {
  return { open: true, round: 2, comment: "", mode: null, flags: [], documentIssues: [], ...over };
}

const EMPTY_CASE: CaseRead = {
  participants: [],
  representations: [],
  poa_mandates: [],
  evidence: [],
  details: {},
  affidavit: null,
};

describe("buildCorrectionDefects", () => {
  it("maps a cheque-date flag to its target, with the filed value as the baseline", () => {
    const draft = createBlankDraft("d1");
    draft.cheques[0].dateOnCheque = "2026-05-14";
    const { defects, byN } = buildCorrectionDefects(
      corrections({
        flags: [
          defect({
            id: "flag-1",
            ref: "CHQ-1[0]",
            label: "Date on cheque",
            section: "Cheque 1",
            note: "wrong",
          }),
        ],
      }),
      draft,
    );
    assert.equal(defects.length, 1);
    assert.equal(defects[0]?.n, 1);
    assert.equal(defects[0]?.note, "wrong");
    assert.equal(defects[0]?.valueAtReturn, "2026-05-14");
    assert.deepEqual(defects[0]?.target, {
      kind: "field",
      step: "cheque",
      instance: 0,
      field: "dateOnCheque",
      label: "Date on cheque",
      sectionLabel: "Cheque 1",
    });
    // byN maps the defect number back to its backend flag, for routing commits.
    assert.equal(byN.get(1)?.id, "flag-1");
    assert.equal(byN.get(1)?.ref, "CHQ-1[0]");
  });

  it("leaves out a document no slot holds and a date the backend marked itself", () => {
    const draft = createBlankDraft("d2");
    const { defects } = buildCorrectionDefects(
      corrections({
        // Derived, read-only, and marked because an earlier date was flagged: the backend
        // counts it answered once its source is, so it is neither asked about nor shown.
        flags: [
          defect({ ref: "JUR-9", section: "JUR", label: "Cause of action", autoMarked: true }),
        ],
        documentIssues: [defect({ ref: "doc-1", kind: "document", label: "Scan" })],
      }),
      draft,
    );
    assert.equal(defects.length, 0);
  });
});

describe("buildCorrectionDefects — a flagged document", () => {
  /** A draft whose complainant holds an identity proof on the case. */
  function draftWithIdProof() {
    const draft = createBlankDraft("d-doc");
    draft.complainants[0].caseParticipantIds = ["p-1"];
    const slot = intakeSlots(draft.intake).find((s) => s.docType === "id-proof");
    assert.ok(slot);
    slot.caseDocumentId = "doc-1";
    return { draft, slot };
  }

  it("points at the slot that holds the document, with the scan scrutiny saw as the baseline", () => {
    const { draft, slot } = draftWithIdProof();
    const { defects, byN } = buildCorrectionDefects(
      corrections({
        documentIssues: [
          defect({
            id: "flag-d",
            ref: "doc-1",
            kind: "document",
            label: "Identity proof",
            reason: "Blurry / unreadable",
            note: "cannot read the number",
          }),
        ],
      }),
      draft,
    );
    assert.equal(defects.length, 1);
    assert.deepEqual(defects[0]?.target, {
      kind: "doc",
      step: "upload",
      slotKey: slot.key,
      label: "Identity proof",
      sectionLabel: "Documents",
    });
    // The reason and the officer's words together are the whole instruction.
    assert.equal(defects[0]?.note, "Blurry / unreadable — cannot read the number");
    // Not whatever the slot holds now, so a replacement still reads as one after a reload.
    assert.equal(defects[0]?.valueAtReturn, caseDocumentRefId("doc-1"));
    assert.equal(byN.get(1)?.id, "flag-d");
  });

  it("is still found after the document has been replaced", () => {
    const { draft, slot } = draftWithIdProof();
    slot.caseDocumentId = "doc-2";
    slot.correctionReplacement = { flaggedDocumentId: "doc-1", fileId: "local-1" };
    const { defects } = buildCorrectionDefects(
      corrections({
        documentIssues: [defect({ ref: "doc-1", kind: "document", label: "Identity proof" })],
      }),
      draft,
    );
    assert.equal(defects.length, 1);
  });

  it("leaves out a document the form has no slot for", () => {
    const { draft } = draftWithIdProof();
    const { defects } = buildCorrectionDefects(
      corrections({ documentIssues: [defect({ ref: "unknown-doc", kind: "document" })] }),
      draft,
    );
    assert.equal(defects.length, 0);
  });
});

describe("buildCorrectionDefects — accused and witnesses", () => {
  it("translates a flag on the third accused person to the row that holds them", () => {
    const draft = createBlankDraft("d-acc");
    draft.accused = [blankAccused(), blankAccused()];
    draft.accused[0].type = "institution";
    draft.accused[0].caseParticipantIds = ["a", "b"];
    draft.accused[1].type = "individual";
    draft.accused[1].name = "rohan";
    draft.accused[1].caseParticipantIds = ["c"];
    const { defects } = buildCorrectionDefects(
      corrections({
        flags: [defect({ ref: "ACC-2[2]", label: "Full name", section: "Accused 3" })],
      }),
      draft,
    );
    assert.equal(defects.length, 1);
    const target = defects[0]?.target;
    assert.equal(target?.kind === "field" && target.instance, 1);
    assert.equal(defects[0]?.valueAtReturn, "rohan");
  });

  it("can only keep as filed the name of a person summoned for a company", () => {
    const draft = createBlankDraft("d-acc2");
    draft.accused[0].type = "institution";
    draft.accused[0].caseParticipantIds = ["a"];
    const { defects } = buildCorrectionDefects(
      corrections({ flags: [defect({ ref: "ACC-2[0]", section: "ACC", label: "Full name" })] }),
      draft,
    );
    assert.equal(defects.length, 1);
    const target = defects[0]?.target;
    assert.equal(target?.kind === "field" && target.explainOnly, true);
  });

  it("reads a witness's filed value as the baseline", () => {
    const draft = createBlankDraft("d-wit");
    draft.witnesses[0].designation = "Manager";
    const { defects } = buildCorrectionDefects(
      corrections({ flags: [defect({ ref: "WIT-4[0]", label: "Designation" })] }),
      draft,
    );
    assert.equal(defects[0]?.valueAtReturn, "Manager");
  });
});

describe("buildCorrectionDefects — power of attorney", () => {
  it("can only keep the answer as filed, as a holder's details cannot be collected here", () => {
    const { defects } = buildCorrectionDefects(
      corrections({ flags: [defect({ ref: "LIT-10[0]", section: "LIT", label: "PoA given?" })] }),
      createBlankDraft("d-poa"),
    );
    assert.equal(defects.length, 1);
    const target = defects[0]?.target;
    // Still a real field, so keeping it restores the filed value and Undo can write it back.
    assert.equal(target?.kind === "field" && target.field, "poa");
    assert.equal(target?.kind === "field" && target.keepOnly, true);
    assert.equal(target?.kind === "field" && target.explainOnly, undefined);
  });
});

describe("hydrateCorrectionDraft", () => {
  it("is stamped with the hydration version, so an older draft is rebuilt", () => {
    const next = hydrateCorrectionDraft(EMPTY_CASE, createBlankDraft("d-ver"), null);
    assert.equal(next.correctionHydration, CORRECTION_HYDRATION_VERSION);
  });

  it("recognises a correction draft by its id", () => {
    assert.equal(isCorrectionDraft({ id: "corr-abc" }), true);
    assert.equal(isCorrectionDraft({ id: "abc" }), false);
  });

  it("returns a draft without throwing on an empty case", () => {
    const draft = createBlankDraft("d3");
    const next = hydrateCorrectionDraft(EMPTY_CASE, draft, null);
    assert.ok(Array.isArray(next.cheques));
    assert.ok(Array.isArray(next.notices));
  });

  it("builds the parties from the case alone, with no blank starter row ahead of them", () => {
    const participant = (
      role: "COMPLAINANT" | "ACCUSED",
      id: string,
      name: string,
      age: number | null,
    ): CaseRead["participants"][number] => ({
      case_participant_id: id,
      person_id: null,
      institution_id: null,
      role,
      ordinal: 1,
      name_at_filing: name,
      gender_at_filing: null,
      age_at_filing: age,
      designation_at_filing: null,
      institution: null,
      disability_status: null,
      permanent_address: null,
      is_party_in_person: false,
      resides_within_jurisdiction: null,
      contact_details_unknown_declared: false,
      party_in_person_affidavit: null,
      additional_details: {},
      updated_at: "2026-12-08T00:00:00Z",
      mobile_numbers: [],
      email_addresses: [],
      addresses: [],
    });
    const read: CaseRead = {
      ...EMPTY_CASE,
      participants: [
        participant("COMPLAINANT", "c-1", "complainant sohan", 22),
        participant("ACCUSED", "a-1", "acc rohan", null),
      ],
    };
    const next = hydrateCorrectionDraft(read, createBlankDraft("d5"), null);
    // Complainant 0 is the real one (a correction on `LIT-5[0]` reads its age), not a blank row.
    assert.equal(next.complainants.length, 1);
    assert.equal(next.complainants[0]?.name, "complainant sohan");
    assert.equal(next.complainants[0]?.age, "22");
    assert.equal(next.accused.length, 1);
    assert.equal(next.accused[0]?.name, "acc rohan");
  });

  it("points the source slots at the scans the case already links", () => {
    const draft = createBlankDraft("d4");
    const read: CaseRead = {
      ...EMPTY_CASE,
      evidence: [
        {
          case_evidence_id: "ev-chq",
          case_document_id: "doc-chq",
          evidence_type: "CHEQUE",
          ordinal: 1,
          evidence_info: { cheque_date: "2026-05-01" },
        },
        {
          case_evidence_id: "ev-memo",
          case_document_id: "doc-memo",
          evidence_type: "RETURN_MEMO",
          ordinal: 1,
          evidence_info: {},
        },
        {
          case_evidence_id: "ev-ldn",
          case_document_id: "doc-ldn",
          evidence_type: "LEGAL_DEMAND_NOTICE",
          ordinal: 1,
          evidence_info: {},
        },
      ],
    };
    const next = hydrateCorrectionDraft(read, draft, null);
    // The scan the autosave reads from the slot is the one the case holds, so a save that
    // changes nothing stays quiet instead of trying to un-link the document (E07029).
    assert.equal(chequeSourceSlot(next, 0, "cheque-front")?.caseDocumentId, "doc-chq");
    assert.equal(chequeSourceSlot(next, 0, "return-memo")?.caseDocumentId, "doc-memo");
    assert.equal(noticeSourceSlot(next, 0, "demand-notice")?.caseDocumentId, "doc-ldn");
  });
});

describe("a correction survives a reload", () => {
  const dateFlag = (over: Partial<CorrectionDefect> = {}) =>
    defect({ id: "flag-1", ref: "CHQ-1[0]", label: "Date on cheque", ...over });

  function chequeDraft(date: string) {
    const draft = createBlankDraft("d-reload");
    draft.cheques[0].dateOnCheque = date;
    return draft;
  }

  it("keeps the value scrutiny saw once the filer has corrected the field", () => {
    const seen = chequeDraft("2026-05-14");
    const flags = corrections({ flags: [dateFlag()] });
    // First look: the baseline is recorded on the draft.
    const recorded = recordCorrectionBaselines(flags, seen);
    assert.deepEqual(recorded.correctionBaseline, { "flag-1": "2026-05-14" });
    // The filer corrects the date, and the screen is reloaded: the draft now holds the new date.
    const reloaded = {
      ...recorded,
      cheques: [{ ...recorded.cheques[0], dateOnCheque: "2026-05-02" }],
    };
    const { defects } = buildCorrectionDefects(flags, reloaded);
    assert.equal(defects[0]?.valueAtReturn, "2026-05-14");
  });

  it("is not recorded over once it is there, so a later look keeps the first value", () => {
    const flags = corrections({ flags: [dateFlag()] });
    const once = recordCorrectionBaselines(flags, chequeDraft("2026-05-14"));
    const edited = { ...once, cheques: [{ ...once.cheques[0], dateOnCheque: "2026-05-02" }] };
    assert.equal(recordCorrectionBaselines(flags, edited), edited);
  });

  it("starts a later round from that round's values, since its flags are new", () => {
    const first = recordCorrectionBaselines(
      corrections({ flags: [dateFlag()] }),
      chequeDraft("2026-05-14"),
    );
    const corrected = { ...first, cheques: [{ ...first.cheques[0], dateOnCheque: "2026-05-02" }] };
    const second = recordCorrectionBaselines(
      corrections({ flags: [dateFlag({ id: "flag-2" })] }),
      corrected,
    );
    assert.equal(second.correctionBaseline?.["flag-1"], "2026-05-14");
    assert.equal(second.correctionBaseline?.["flag-2"], "2026-05-02");
  });

  it("reads a flag already answered as corrected, when first seen, as changed", () => {
    // A draft rebuilt mid-round: the original is gone, so it is recorded as empty — which differs.
    const draft = chequeDraft("2026-05-02");
    const flags = corrections({ flags: [dateFlag({ answerKind: "CORRECTED" })] });
    const recorded = recordCorrectionBaselines(flags, draft);
    assert.equal(recorded.correctionBaseline?.["flag-1"], "");
    assert.equal(buildCorrectionDefects(flags, recorded).defects[0]?.valueAtReturn, "");
  });

  it("records nothing for a flag the form cannot correct", () => {
    const draft = chequeDraft("2026-05-14");
    const flags = corrections({ flags: [defect({ id: "f", ref: "ZZZ-1[0]" })] });
    assert.equal(recordCorrectionBaselines(flags, draft), draft);
  });

  it("brings back a flag kept as filed, with the reason given", () => {
    const flags = corrections({
      flags: [dateFlag({ answerKind: "EXPLAINED", answer: "  the date is correct " })],
    });
    const { defects } = buildCorrectionDefects(flags, chequeDraft("2026-05-14"));
    assert.deepEqual(defects[0]?.resolution, {
      how: "kept",
      value: "2026-05-14",
      reason: "the date is correct",
      at: "",
    });
  });

  it("does not mark an unanswered flag, or a corrected one, as kept", () => {
    const draft = chequeDraft("2026-05-14");
    for (const answerKind of [undefined, null, "CORRECTED"]) {
      const flags = corrections({ flags: [dateFlag({ answerKind })] });
      assert.equal(buildCorrectionDefects(flags, draft).defects[0]?.resolution, undefined);
    }
  });

  it("lists what the backend already holds as answered", () => {
    const draft = chequeDraft("2026-05-02");
    const flags = corrections({
      flags: [
        dateFlag({ id: "kept", ref: "CHQ-1[0]", answerKind: "EXPLAINED", answer: "right" }),
        dateFlag({ id: "done", ref: "CHQ-9[0]", answerKind: "CORRECTED" }),
        dateFlag({ id: "open", ref: "CHQ-8[0]" }),
      ],
    });
    draft.cheques[0].returnDate = "2026-05-09";
    const { defects, byN } = buildCorrectionDefects(flags, draft);
    const answered = answeredCorrections(defects, byN, draft);
    assert.deepEqual([...answered.keptReasons], [[1, "right"]]);
    assert.deepEqual([...answered.correctedValues], [[2, "2026-05-09"]]);
  });
});

describe("a flag the form cannot correct", () => {
  const draft = () => createBlankDraft("d-explain");

  it("still gets a card, which can only keep the filed value", () => {
    // The advocate's name is picked from a directory, not typed: nothing here to edit.
    const { defects, byN } = buildCorrectionDefects(
      corrections({
        flags: [
          defect({
            id: "f-adv",
            ref: "ADV-4[0]",
            section: "ADV",
            label: "Full name",
            note: "check",
          }),
        ],
      }),
      draft(),
    );
    assert.equal(defects.length, 1);
    assert.deepEqual(defects[0]?.target, {
      kind: "field",
      step: "advocate",
      instance: 0,
      field: "ADV-4",
      label: "Full name",
      sectionLabel: "ADV",
      explainOnly: true,
    });
    // It has no value of its own, so it is always the value scrutiny saw.
    assert.equal(defects[0]?.valueAtReturn, "");
    assert.equal(byN.get(1)?.id, "f-adv");
  });

  it("is placed by the backend's section, so the affidavit (ref PRY-4) is not the prayer", () => {
    const step = (section: string, ref: string) => {
      const { defects } = buildCorrectionDefects(
        corrections({ flags: [defect({ ref, section })] }),
        draft(),
      );
      const target = defects[0]?.target;
      return target?.kind === "field" ? target.step : null;
    };
    assert.equal(step("AFF", "PRY-4[0]"), "affidavit");
    assert.equal(step("PRY", "PRY-2[0]"), "adr-prayer");
    assert.equal(step("LIT", "LIT-3[0]"), "complainant");
    assert.equal(step("WIT", "WIT-5[0]"), "witnesses");
    assert.equal(step("JUR", "JUR-12"), "jurisdiction");
  });

  it("is not made for a flag the backend marked itself", () => {
    const { defects } = buildCorrectionDefects(
      corrections({
        flags: [defect({ ref: "JUR-10", section: "JUR", label: "Filing date", autoMarked: true })],
      }),
      draft(),
    );
    assert.equal(defects.length, 0);
  });

  it("is not made for a section the screen has no step for", () => {
    const { defects } = buildCorrectionDefects(
      corrections({ flags: [defect({ ref: "ZZZ-1[0]", section: "ZZZ" })] }),
      draft(),
    );
    assert.equal(defects.length, 0);
  });

  it("comes back kept, with its reason, when it was kept before", () => {
    const { defects } = buildCorrectionDefects(
      corrections({
        flags: [
          defect({
            ref: "ADV-4[0]",
            section: "ADV",
            answerKind: "EXPLAINED",
            answer: "the name is right",
          }),
        ],
      }),
      draft(),
    );
    assert.equal(defects[0]?.resolution?.how, "kept");
    assert.equal(defects[0]?.resolution?.reason, "the name is right");
  });

  it("is not given a baseline to remember", () => {
    const d = draft();
    const flags = corrections({ flags: [defect({ id: "f", ref: "ADV-4[0]", section: "ADV" })] });
    assert.equal(recordCorrectionBaselines(flags, d), d);
  });

  it("takes the form's words for where it sits, when given them", () => {
    const { defects } = buildCorrectionDefects(
      corrections({ flags: [defect({ ref: "LIT-3[1]", section: "LIT" })] }),
      draft(),
      {
        section: (target) =>
          target.kind === "field" ? `Complainant ${(target.instance ?? 0) + 1}` : undefined,
      },
    );
    assert.equal(defects[0]?.target.sectionLabel, "Complainant 2");
  });
});
