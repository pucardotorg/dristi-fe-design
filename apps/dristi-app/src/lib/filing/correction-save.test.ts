import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { blankAccused, createBlankDraft } from "./blank";
import { replaceFlaggedDocument, saveCorrectionField } from "./correction-save";
import type { CaseFilingRepository } from "./data/repository";
import { caseDocumentRefId } from "./files";
import { accusedBodies, complainantBodies, witnessBodies } from "./parties";
import { intakeSlots } from "./selectors";
import type { FilingDraft } from "./types";

type Call = { op: "participant" | "evidence" | "details"; id: string; body: unknown };

function fakeApi() {
  const calls: Call[] = [];
  const api: Pick<CaseFilingRepository, "updateEvidence" | "updateParticipant" | "saveDetails"> = {
    async updateEvidence(_caseId, id, patch) {
      calls.push({ op: "evidence", id, body: patch });
      return { caseEvidenceId: id, evidenceType: "CHEQUE", ordinal: 1 };
    },
    async updateParticipant(_caseId, id, patch) {
      calls.push({ op: "participant", id, body: patch });
    },
    async saveDetails(_caseId, section, body) {
      calls.push({ op: "details", id: section, body });
    },
  };
  return { api, calls };
}

const KOLLAM = {
  line1: "1 Hill Road",
  city: "Kollam",
  district: "Kollam",
  state: "Kerala",
  pin: "691001",
};

/** A draft whose one complainant is on the case, with what the case holds as its saved body. */
function savedDraft(): FilingDraft {
  const d = createBlankDraft("d-save");
  const c = d.complainants[0];
  c.name = "complainant sohan";
  c.age = "22";
  c.res = { ...KOLLAM };
  c.caseParticipantIds = ["p-1"];
  c.savedBodies = [JSON.stringify(complainantBodies(c)[0])];
  return d;
}

describe("saveCorrectionField — a complainant (LIT)", () => {
  it("writes the whole party once something about it changed", async () => {
    const d = savedDraft();
    d.complainants[0].age = "23";
    const { api, calls } = fakeApi();
    const saved: unknown[] = [];
    const sent = await saveCorrectionField(api, "case-1", "LIT-5[0]", d, (party) =>
      saved.push(party),
    );
    assert.equal(sent, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.op, "participant");
    assert.equal(calls[0]?.id, "p-1");
    // The party goes whole: the age that changed and the address that did not.
    assert.equal(JSON.parse(JSON.stringify(calls[0]?.body)).age_at_filing, 23);
    assert.equal(JSON.parse(JSON.stringify(calls[0]?.body)).addresses[0].line1, KOLLAM.line1);
    // …and the caller is told which party was written and what the case now holds.
    assert.deepEqual(saved, [
      {
        section: "LIT",
        record: 0,
        role: "complainants",
        row: 0,
        savedBody: JSON.stringify(complainantBodies(d.complainants[0])[0]),
      },
    ]);
  });

  it("writes a corrected address", async () => {
    const d = savedDraft();
    d.complainants[0].res = { ...KOLLAM, city: "Kochi", pin: "682001" };
    const { api, calls } = fakeApi();
    assert.equal(await saveCorrectionField(api, "case-1", "LIT-9[0]", d), true);
    assert.equal(JSON.parse(JSON.stringify(calls[0]?.body)).addresses[0].city, "Kochi");
  });

  it("sends nothing when the party is as the case already holds it", async () => {
    // A write answers every open flag on the party as corrected, so an unchanged one is not sent.
    const { api, calls } = fakeApi();
    assert.equal(await saveCorrectionField(api, "case-1", "LIT-5[0]", savedDraft()), false);
    assert.equal(calls.length, 0);
  });

  it("waits while the address is missing a part, rather than send one the backend refuses", async () => {
    const d = savedDraft();
    d.complainants[0].age = "23";
    d.complainants[0].res = { ...KOLLAM, city: "" };
    const { api, calls } = fakeApi();
    assert.equal(await saveCorrectionField(api, "case-1", "LIT-5[0]", d), false);
    assert.equal(calls.length, 0);
  });

  it("does nothing for a complainant that is not on the case", async () => {
    const d = savedDraft();
    d.complainants[0].caseParticipantIds = [];
    d.complainants[0].age = "23";
    const { api, calls } = fakeApi();
    assert.equal(await saveCorrectionField(api, "case-1", "LIT-5[0]", d), false);
    assert.equal(calls.length, 0);
  });
});

describe("saveCorrectionField — an accused (ACC) and a witness (WIT)", () => {
  it("writes an accused person's name, found through the backend's index of accused people", async () => {
    const d = createBlankDraft("d-acc");
    // Row 0 is a company with two people summoned for it; row 1 is the individual the flag names
    // as the third accused person (`ACC-2[2]`).
    d.accused = [blankAccused(), blankAccused()];
    d.accused[0].type = "institution";
    d.accused[0].caseParticipantIds = ["p-a", "p-b"];
    d.accused[1].type = "individual";
    d.accused[1].name = "rohan";
    d.accused[1].caseParticipantIds = ["p-c"];
    d.accused[1].savedBodies = [JSON.stringify(accusedBodies(d.accused[1])[0])];
    d.accused[1].name = "rohan kumar";
    const { api, calls } = fakeApi();
    const saved: unknown[] = [];
    assert.equal(
      await saveCorrectionField(api, "case-1", "ACC-2[2]", d, (p) => saved.push(p)),
      true,
    );
    assert.equal(calls[0]?.id, "p-c");
    assert.equal(JSON.parse(JSON.stringify(calls[0]?.body)).name_at_filing, "rohan kumar");
    assert.deepEqual(saved, [
      {
        section: "ACC",
        record: 2,
        role: "accused",
        row: 1,
        savedBody: JSON.stringify(accusedBodies(d.accused[1])[0]),
      },
    ]);
  });

  it("does not write an accused that is a company, or that no row holds", async () => {
    const d = createBlankDraft("d-acc2");
    d.accused[0].type = "institution";
    d.accused[0].caseParticipantIds = ["p-a"];
    const { api, calls } = fakeApi();
    assert.equal(await saveCorrectionField(api, "case-1", "ACC-2[0]", d), false);
    assert.equal(await saveCorrectionField(api, "case-1", "ACC-2[5]", d), false);
    assert.equal(calls.length, 0);
  });

  it("writes a witness, sending only when something changed", async () => {
    const d = createBlankDraft("d-wit");
    const w = d.witnesses[0];
    w.fullName = "raj";
    w.designation = "Manager";
    w.caseParticipantIds = ["p-w"];
    w.savedBodies = [JSON.stringify(witnessBodies(w)[0])];
    const { api, calls } = fakeApi();
    assert.equal(await saveCorrectionField(api, "case-1", "WIT-1[0]", d), false);
    w.age = "41";
    assert.equal(await saveCorrectionField(api, "case-1", "WIT-2[0]", d), true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.id, "p-w");
    assert.equal(JSON.parse(JSON.stringify(calls[0]?.body)).age_at_filing, 41);
  });
});

describe("saveCorrectionField — the other parts of the case", () => {
  it("writes a cheque's leaf through its evidence row", async () => {
    const d = createBlankDraft("d-chq");
    d.cheques[0].chequeEvidenceId = "ev-1";
    d.cheques[0].dateOnCheque = "2026-05-01";
    const { api, calls } = fakeApi();
    assert.equal(await saveCorrectionField(api, "case-1", "CHQ-1[0]", d), true);
    assert.deepEqual([calls[0]?.op, calls[0]?.id], ["evidence", "ev-1"]);
  });

  it("has no write for an unknown ref", async () => {
    const { api, calls } = fakeApi();
    const d = savedDraft();
    assert.equal(await saveCorrectionField(api, "case-1", "junk", d), false);
    assert.equal(calls.length, 0);
  });

  it("saves the whole jurisdiction section for any JUR field (the screen enforces explain-only)", async () => {
    const { api, calls } = fakeApi();
    const d = savedDraft();
    // JUR-9 is auto-derived and explain-only on screen, but the save layer does not distinguish —
    // it PUT-s the whole section. In practice, JUR-9 never arrives here from the correction screen.
    assert.equal(await saveCorrectionField(api, "case-1", "JUR-9", d), true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.op, "details");
  });
});

describe("replaceFlaggedDocument", () => {
  /** A draft whose identity-proof slot holds a document on the case — the one scrutiny flagged. */
  function flaggedDraft() {
    const d = createBlankDraft("d-replace");
    const slot = intakeSlots(d.intake).find((s) => s.docType === "id-proof");
    assert.ok(slot);
    slot.caseDocumentId = "doc-1";
    slot.file = {
      id: caseDocumentRefId("doc-1"),
      name: "old.pdf",
      size: 10,
      type: "application/pdf",
      ext: "PDF",
    };
    return { d, slot };
  }

  const chosen = { id: "local-1", name: "new.pdf", size: 20, type: "application/pdf", ext: "PDF" };

  function replacer() {
    const sent: Array<{ caseId: string; documentId: string; fileName: string }> = [];
    const api: Pick<CaseFilingRepository, "replaceDocument"> = {
      async replaceDocument(caseId, documentId, _file, fileName) {
        sent.push({ caseId, documentId, fileName });
        return { caseId, caseDocumentId: "doc-2", documentType: "IDENTITY_PROOF" };
      },
    };
    return { api, sent };
  }

  it("sends the file the filer chose, in place of the flagged document", async () => {
    const { d, slot } = flaggedDraft();
    slot.file = chosen;
    const { api, sent } = replacer();
    const told: unknown[] = [];
    const did = await replaceFlaggedDocument(
      api,
      "case-1",
      "doc-1",
      d,
      async () => new Blob(["x"]),
      (slotKey, replacement) => told.push([slotKey, replacement]),
    );
    assert.equal(did, true);
    assert.deepEqual(sent, [{ caseId: "case-1", documentId: "doc-1", fileName: "new.pdf" }]);
    // The caller records the new document, and which flagged one and which file it answers.
    assert.deepEqual(told, [
      [slot.key, { caseDocumentId: "doc-2", flaggedDocumentId: "doc-1", fileId: "local-1" }],
    ]);
  });

  it("sends nothing while the slot still holds the file scrutiny saw", async () => {
    const { d } = flaggedDraft();
    const { api, sent } = replacer();
    const did = await replaceFlaggedDocument(
      api,
      "case-1",
      "doc-1",
      d,
      async () => null,
      () => {},
    );
    assert.equal(did, false);
    assert.equal(sent.length, 0);
  });

  it("does not send a file it already sent", async () => {
    const { d, slot } = flaggedDraft();
    slot.file = chosen;
    slot.caseDocumentId = "doc-2";
    slot.correctionReplacement = { flaggedDocumentId: "doc-1", fileId: "local-1" };
    const { api, sent } = replacer();
    const did = await replaceFlaggedDocument(
      api,
      "case-1",
      "doc-1",
      d,
      async () => new Blob(["x"]),
      () => {},
    );
    assert.equal(did, false);
    assert.equal(sent.length, 0);
  });

  it("replaces the latest document when the filer chooses another file", async () => {
    const { d, slot } = flaggedDraft();
    slot.file = { ...chosen, id: "local-2", name: "newer.pdf" };
    slot.caseDocumentId = "doc-2";
    slot.correctionReplacement = { flaggedDocumentId: "doc-1", fileId: "local-1" };
    const { api, sent } = replacer();
    await replaceFlaggedDocument(
      api,
      "case-1",
      "doc-1",
      d,
      async () => new Blob(["x"]),
      () => {},
    );
    // The second file replaces the first's document, not the one scrutiny saw.
    assert.deepEqual(sent, [{ caseId: "case-1", documentId: "doc-2", fileName: "newer.pdf" }]);
  });

  it("fails, rather than send nothing quietly, when the chosen file is gone from the browser", async () => {
    const { d, slot } = flaggedDraft();
    slot.file = chosen;
    const { api, sent } = replacer();
    await assert.rejects(
      replaceFlaggedDocument(
        api,
        "case-1",
        "doc-1",
        d,
        async () => null,
        () => {},
      ),
    );
    assert.equal(sent.length, 0);
  });

  it("does nothing for a flag no slot holds", async () => {
    const { d, slot } = flaggedDraft();
    slot.file = chosen;
    const { api, sent } = replacer();
    const did = await replaceFlaggedDocument(
      api,
      "case-1",
      "unknown",
      d,
      async () => new Blob(["x"]),
      () => {},
    );
    assert.equal(did, false);
    assert.equal(sent.length, 0);
  });
});
