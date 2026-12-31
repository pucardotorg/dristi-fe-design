import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isApiError } from "@/lib/api";

import { blankAccused, blankComplainant, blankRepresentative, blankWitness } from "./blank";
import { accusedFromCase, complainantsFromCase, witnessesFromCase } from "./case-read";
import { caseFilingCopy } from "./content";
import { caseFilingSource } from "./data";
import { caseFilingErrorMessage } from "./data/cases-api";
import {
  SANDBOX_ADVOCATES,
  SandboxCaseFiling,
  memoryCaseStore,
  type CaseStore,
} from "./data/indexeddb";
import { accusedBodies, complainantBodies, saveParty, witnessBodies } from "./parties";

const addr = {
  line1: "12 MG Road",
  city: "Kollam",
  pin: "691001",
  district: "Kollam",
  state: "Kerala",
};

function sandbox(store: CaseStore = memoryCaseStore(), { paperSigningConfirmation = false } = {}) {
  return new SandboxCaseFiling(
    store,
    async () => ({ name: "Anjali Nair", mobile: "8009460966" }),
    paperSigningConfirmation,
  );
}

/** JSON as it goes over the wire: fields left `undefined` are not sent. */
const wire = (value: unknown) => JSON.parse(JSON.stringify(value));

async function rejectsWith(promise: Promise<unknown>, status: number, code?: string) {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(isApiError(error), "an ApiError, as the backend's client throws");
    assert.equal(error.status, status);
    if (code) assert.ok(error.hasCode(code), `code ${code}`);
    return true;
  });
}

function complainant() {
  const c = blankComplainant();
  c.name = "Asha Menon";
  c.mobile = "9876543210";
  c.email = "asha@example.com";
  c.age = "42";
  c.gender = "female";
  c.differentlyAbled = "no";
  c.res = { ...addr };
  c.permSame = "no";
  c.perm = { ...addr, line1: "4 Beach Road" };
  return c;
}

function companyAccused() {
  const a = blankAccused();
  a.type = "institution";
  a.entType = "partnership";
  a.name = "Ravi & Sons";
  a.contacts = [{ mobile: "0474 2233445", email: "legal@ravisons.in" }];
  a.addresses = [{ addr: { ...addr }, police: "Kollam East" }];
  a.jurisdiction = "no";
  const partner = (name: string, mobile: string) => ({
    ...blankRepresentative(),
    name,
    designation: "Partner",
    mobile,
    addr: { ...addr },
    police: "Kollam West",
  });
  a.reps = [partner("Ravi Kumar", "9123456780"), partner("Sunil Kumar", "9123456781")];
  return a;
}

function witness() {
  const w = blankWitness();
  w.fullName = "Latha R.";
  w.designation = "Branch manager";
  w.age = "51";
  w.prove = "The cheque was presented and returned.";
  w.contacts = [{ mobile: "9447000001", email: "" }];
  w.addresses = [{ addr: { ...addr }, police: "Kollam East" }];
  return w;
}

describe("caseFilingSource", () => {
  it("uses the sandbox only when sign-in is in the sandbox too", () => {
    assert.equal(caseFilingSource("sandbox", "sandbox"), "sandbox");
    // `npm run dev` and staging: sandbox drafts, real sign-in, cases on the backend.
    assert.equal(caseFilingSource("sandbox", "api"), "api");
    assert.equal(caseFilingSource("api", "api"), "api");
    assert.equal(caseFilingSource("api", "sandbox"), "api");
  });
});

describe("the sandbox case", () => {
  it("has nothing to read until the first save creates it", async () => {
    const api = sandbox();
    const { caseId } = await api.startDraft();
    await rejectsWith(api.getCase(caseId), 404);
    await api.saveDetails(caseId, "jurisdiction_limitation", { police_station: "Kollam East" });
    const read = await api.getCase(caseId);
    assert.deepEqual(read.details, { jurisdiction_limitation: { police_station: "Kollam East" } });
  });

  it("refuses a save to a draft session it never opened", async () => {
    await rejectsWith(sandbox().saveAffidavit("no-such-case", "<p>Sworn</p>"), 404);
  });

  it("gives back a complainant exactly as the step sent them", async () => {
    const api = sandbox();
    const { caseId } = await api.startDraft();
    const bodies = complainantBodies(complainant());
    const saved = await saveParty(api, caseId, "complainants", bodies, {});
    assert.equal(saved.error, undefined);
    const [back] = complainantsFromCase(await api.getCase(caseId), [], null).parties;
    assert.deepEqual(wire(complainantBodies(back)), wire(bodies));
  });

  it("gives back a company accused, with everyone summoned for it, as sent", async () => {
    const api = sandbox();
    const { caseId } = await api.startDraft();
    const bodies = accusedBodies(companyAccused());
    const saved = await saveParty(api, caseId, "accused", bodies, {});
    assert.equal(saved.error, undefined);
    const read = await api.getCase(caseId);
    // One institution on the case, whoever is summoned for it.
    assert.equal(new Set(read.participants.map((p) => p.institution_id)).size, 1);
    const [back] = accusedFromCase(read, []).parties;
    assert.deepEqual(wire(accusedBodies(back)), wire(bodies));
  });

  it("gives back a witness as sent, and refuses the same witness twice", async () => {
    const api = sandbox();
    const { caseId } = await api.startDraft();
    const [body] = witnessBodies(witness());
    await api.addParty(caseId, "witnesses", body);
    const [back] = witnessesFromCase(await api.getCase(caseId), []).parties;
    assert.deepEqual(wire(witnessBodies(back)), wire([body]));
    await rejectsWith(api.addParty(caseId, "witnesses", body), 400, "E07033");
    assert.equal(
      caseFilingErrorMessage(await api.addParty(caseId, "witnesses", body).catch((e) => e)),
      caseFilingCopy.witnessExists,
    );
  });

  it("adds the filer as themselves, from their account", async () => {
    const api = sandbox();
    const { caseId } = await api.startDraft();
    const [body] = complainantBodies(complainant(), true);
    await api.addParty(caseId, "complainants", { ...body, person: undefined, self: true });
    const [p] = (await api.getCase(caseId)).participants;
    assert.equal(p.name_at_filing, "Anjali Nair");
  });

  it("refuses a complainant company with no PAN, CIN or declaration", async () => {
    const api = sandbox();
    const { caseId } = await api.startDraft();
    await rejectsWith(
      api.addParty(caseId, "complainants", {
        institution: { entity_name: "Kollam Traders" },
        is_party_in_person: false,
        additional_details: {},
      }),
      400,
    );
  });

  it("takes a removed complainant's PoA holder and advocate off, and renumbers", async () => {
    const api = sandbox();
    const { caseId } = await api.startDraft();
    const [body] = complainantBodies(complainant());
    const first = await api.addParty(caseId, "complainants", body);
    const second = await api.addParty(caseId, "complainants", {
      ...body,
      person: { name: "Rajan K. Nair" },
      mobile_numbers: ["+919000000001"],
    });
    const advocate = SANDBOX_ADVOCATES[0];
    await api.addAdvocate(caseId, advocate.id, [first.participantId, second.participantId]);
    await api.addPoaHolder(caseId, {
      person: { name: "Mini Joseph" },
      addresses: [
        {
          line1: "1 Hill Road",
          city: "Kollam",
          pincode: "691001",
          district: "Kollam",
          state: "Kerala",
        },
      ],
      represented_participant_ids: [first.participantId],
      additional_details: {},
    });

    await api.removeParticipant(caseId, first.participantId);
    const read = await api.getCase(caseId);
    assert.deepEqual(
      read.participants.map((p) => [p.role, p.ordinal, p.name_at_filing]),
      [["COMPLAINANT", 1, "Rajan K. Nair"]],
    );
    assert.deepEqual(
      read.representations.map((r) => r.client_participant_id),
      [second.participantId],
    );
    assert.deepEqual(read.poa_mandates, []);
  });

  it("takes a PoA holder off when their last mandate is revoked", async () => {
    const api = sandbox();
    const { caseId } = await api.startDraft();
    const [body] = complainantBodies(complainant());
    const c = await api.addParty(caseId, "complainants", body);
    const holder = await api.addPoaHolder(caseId, {
      person: { name: "Mini Joseph" },
      represented_participant_ids: [c.participantId],
      additional_details: {},
    });
    await api.revokePoaMandate(caseId, holder.mandateIds[0]);
    const read = await api.getCase(caseId);
    assert.equal(
      read.participants.some((p) => p.role === "POA_HOLDER"),
      false,
    );
  });

  it("numbers evidence per type and never reuses a removed row's number", async () => {
    const api = sandbox();
    const { caseId } = await api.startDraft();
    const cheque = (cheque_number: string) =>
      api.addEvidence(caseId, { evidenceType: "CHEQUE", evidenceInfo: { cheque_number } });
    const one = await cheque("000101");
    await api.addEvidence(caseId, { evidenceType: "RETURN_MEMO", evidenceInfo: {} });
    const two = await cheque("000102");
    assert.deepEqual([one.ordinal, two.ordinal], [1, 2]);
    await api.deleteEvidence(caseId, one.caseEvidenceId);
    const three = await cheque("000103");
    assert.equal(three.ordinal, 3);
  });

  it("links a scan from its evidence row, and refuses links the backend refuses", async () => {
    const api = sandbox();
    const { caseId } = await api.startDraft();
    const file = new Blob(["scan"], { type: "image/png" });
    const cheque = await api.addEvidence(caseId, { evidenceType: "CHEQUE", evidenceInfo: {} });
    // A scan never carries its evidence id (E07031).
    await rejectsWith(
      api.uploadDocument(caseId, file, "cheque.png", "BOUNCED_CHEQUE", {
        caseEvidenceId: cheque.caseEvidenceId,
      }),
      400,
      "E07031",
    );
    // A notice paper links only to a demand notice (E07030).
    const paper = api.uploadDocument(caseId, file, "dispatch.png", "PROOF_OF_DISPATCH", {
      caseEvidenceId: cheque.caseEvidenceId,
    });
    const refusedPaper: unknown = await paper.catch((e: unknown) => e);
    assert.equal(caseFilingErrorMessage(refusedPaper), caseFilingCopy.noticeLinkFailed);

    const scan = await api.uploadDocument(caseId, file, "cheque.png", "BOUNCED_CHEQUE");
    await api.updateEvidence(caseId, cheque.caseEvidenceId, {
      caseDocumentId: scan.caseDocumentId,
    });
    assert.equal((await api.getCase(caseId)).evidence[0].case_document_id, scan.caseDocumentId);
    await api.deleteDocument(caseId, scan.caseDocumentId);
    assert.equal((await api.getCase(caseId)).evidence[0].case_document_id, null);
  });

  it("refuses a file over 10 MB and an empty affidavit", async () => {
    const api = sandbox();
    const { caseId } = await api.startDraft();
    const big = new Blob([new Uint8Array(10 * 1024 * 1024 + 1)]);
    await rejectsWith(api.uploadDocument(caseId, big, "big.pdf", "AFFIDAVIT"), 413);
    await rejectsWith(api.saveAffidavit(caseId, "<p>&nbsp;</p>"), 400);
  });

  it("finds approved advocates by name or Bar number, from two characters", async () => {
    const api = sandbox();
    assert.deepEqual(await api.searchAdvocates("K"), []);
    assert.deepEqual(
      (await api.searchAdvocates("k/2204")).map((a) => a.name),
      ["Thomas Kurian"],
    );
  });

  it("names every missing piece, then passes a complete case", async () => {
    const api = sandbox();
    const { caseId } = await api.startDraft();
    const [body] = complainantBodies(complainant());
    const c = await api.addParty(caseId, "complainants", body);
    let result = await api.validateCase(caseId);
    assert.equal(result.isValid, false);
    assert.deepEqual(
      result.errors.map((e) => e.field),
      [
        `participants.${c.participantId}`,
        "participants.accused",
        "evidence.cheque",
        "evidence.return_memo",
        "evidence.legal_demand_notice",
        "details.jurisdiction_limitation",
        "details.adr_other_prayer",
        "affidavit",
      ],
    );

    await api.addAdvocate(caseId, SANDBOX_ADVOCATES[0].id, [c.participantId]);
    await saveParty(api, caseId, "accused", accusedBodies(companyAccused()), {});
    for (const evidenceType of ["CHEQUE", "RETURN_MEMO", "LEGAL_DEMAND_NOTICE"] as const) {
      await api.addEvidence(caseId, { evidenceType, evidenceInfo: {} });
    }
    await api.saveDetails(caseId, "jurisdiction_limitation", {});
    await api.saveDetails(caseId, "adr_other_prayer", {});
    await api.saveAffidavit(caseId, "<p>I solemnly affirm.</p>");
    result = await api.validateCase(caseId);
    assert.deepEqual(result, { isValid: true, errors: [] });
  });
});

describe("signing in the sandbox", () => {
  /** A complete case: one complainant with an advocate, and everything else the check asks. */
  async function completeCase(
    store: CaseStore = memoryCaseStore(),
    options: { paperSigningConfirmation?: boolean } = {},
  ) {
    const api = sandbox(store, options);
    const { caseId } = await api.startDraft();
    const [body] = complainantBodies(complainant());
    const c = await api.addParty(caseId, "complainants", body);
    await api.addAdvocate(caseId, SANDBOX_ADVOCATES[0].id, [c.participantId]);
    await saveParty(api, caseId, "accused", accusedBodies(companyAccused()), {});
    for (const evidenceType of ["CHEQUE", "RETURN_MEMO", "LEGAL_DEMAND_NOTICE"] as const) {
      await api.addEvidence(caseId, { evidenceType, evidenceInfo: {} });
    }
    await api.saveDetails(caseId, "jurisdiction_limitation", {});
    await api.saveDetails(caseId, "adr_other_prayer", {});
    await api.saveAffidavit(caseId, "<p>I solemnly affirm.</p>");
    return { api, caseId, participantId: c.participantId };
  }

  it("prepares a package only once the case is frozen", async () => {
    const { api, caseId, participantId } = await completeCase();
    assert.equal(await api.getSigningPackage(caseId), null);
    await rejectsWith(api.prepareSigningPackage(caseId), 409, "E07004");

    await api.submitForSigning(caseId);
    const pkg = await api.prepareSigningPackage(caseId);
    assert.deepEqual(
      pkg.signatories.map((s) => [s.caseParticipantId, s.label, s.hasSigned]),
      [[participantId, "Complainant 1", false]],
    );
    assert.equal(pkg.placeholders[0].caseParticipantId, participantId);
    assert.deepEqual(await api.prepareSigningPackage(caseId), pkg, "the same package again");
    assert.deepEqual(await api.getSigningPackage(caseId), pkg);
  });

  it("sends and checks a paper signing OTP only once the case is frozen (SIG-05)", async () => {
    const { api, caseId } = await completeCase();
    await rejectsWith(api.sendSigningOtp(caseId, "sig-c-1"), 409, "E07004");
    await rejectsWith(api.verifySigningOtp(caseId, "sig-c-1", "123456"), 409, "E07004");

    await api.submitForSigning(caseId);
    await api.sendSigningOtp(caseId, "sig-c-1");
    assert.equal(await api.verifySigningOtp(caseId, "sig-c-1", "123456"), true);
    assert.equal(await api.verifySigningOtp(caseId, "sig-c-1", "12345"), false);
  });

  it("refuses edits while frozen, and allows them after going back to draft", async () => {
    const { api, caseId } = await completeCase();
    await api.submitForSigning(caseId);
    await rejectsWith(api.saveAffidavit(caseId, "<p>Changed.</p>"), 409, "E07001");
    await rejectsWith(api.submitForSigning(caseId), 409, "E07004");

    await api.returnToDraft(caseId, "Fixing the affidavit");
    await api.saveAffidavit(caseId, "<p>Changed.</p>");
    assert.equal(await api.getSigningPackage(caseId), null);
    await rejectsWith(api.returnToDraft(caseId, "again"), 409, "E07004");
  });

  it("lists a case for its complainant too, from the draft, on the filing side", async () => {
    const store = memoryCaseStore();
    const { api, caseId, participantId } = await completeCase(store);
    // The complainant's own account: the mobile number the filer entered for them.
    const complainantApi = new SandboxCaseFiling(store, async () => ({
      name: "Asha Menon",
      mobile: "9876543210",
    }));
    const [draft] = await complainantApi.listCases(["DRAFT_IN_PROGRESS"], undefined, "involved");
    assert.equal(draft?.id, caseId, "a draft is theirs to work on too");
    assert.equal(draft.myRole, "COMPLAINANT");
    assert.equal(draft.filingSide, true);
    assert.equal(draft.signaturesTotal, null);

    await api.submitForSigning(caseId);
    await api.prepareSigningPackage(caseId);
    assert.deepEqual(await complainantApi.listCases([]), [], "not one they started");
    const [row] = await complainantApi.listCases(["PENDING_SIGN"], undefined, "involved");
    assert.equal(row.id, caseId);
    assert.equal(row.myRole, "COMPLAINANT");
    assert.equal(row.filingSide, true);
    assert.equal(row.signaturesDone, 0);
    assert.equal(row.signaturesTotal, 1);
    assert.equal(row.mySignatureOwed, true);

    const [filer] = await api.listCases(["PENDING_SIGN"], undefined, "involved");
    assert.equal(filer.myRole, "FILER");
    assert.equal(filer.filingSide, true);
    assert.equal(filer.mySignatureOwed, false);

    await api.recordSignature(caseId, participantId, "signed-file-1");
    const [after] = await complainantApi.listCases(["PENDING_SIGN"], undefined, "involved");
    assert.equal(after.signaturesDone, 1);
    assert.equal(after.mySignatureOwed, false);
  });

  it("lists nobody else's case in the involved scope", async () => {
    const store = memoryCaseStore();
    const { api, caseId } = await completeCase(store);
    await api.submitForSigning(caseId);
    const stranger = new SandboxCaseFiling(store, async () => ({
      name: "X",
      mobile: "9000000001",
    }));
    assert.deepEqual(await stranger.listCases([], undefined, "involved"), []);
  });

  it("records a signature on top of the current copy", async () => {
    const { api, caseId, participantId } = await completeCase();
    await api.submitForSigning(caseId);
    await api.prepareSigningPackage(caseId);
    await api.recordSignature(caseId, participantId, "signed-file-1");
    const pkg = await api.getSigningPackage(caseId);
    assert.equal(pkg?.currentFileId, "signed-file-1");
    assert.equal(pkg?.signatories[0].hasSigned, true);
    assert.equal(pkg?.status, "COMPLETE");
    await rejectsWith(api.recordSignature(caseId, participantId, "signed-file-2"), 409);
  });

  it("answers a seeded sample draft, which has no case, with the sample PDF", async (t) => {
    const api = sandbox();
    const pdf = new Blob(["%PDF-"], { type: "application/pdf" });
    t.mock.method(globalThis, "fetch", async () => new Response(pdf));
    const got = await api.getComplaintPdf("sample-draft-7");
    assert.equal(got.type, "application/pdf");
    await rejectsWith(api.getComplaintPdf("not-a-case"), 404);
  });

  const pdf = new Blob(["%PDF-1.7"], { type: "application/pdf" });

  it("signs on paper: switch, then the upload alone signs everyone", async () => {
    const { api, caseId } = await completeCase();
    await api.submitForSigning(caseId);
    await api.prepareSigningPackage(caseId);
    await api.switchToPaperSigning(caseId);
    assert.equal((await api.getFilingSettings()).paperSigningConfirmation, false);
    const uploaded = await api.uploadPaperSignedCopy(caseId, pdf, "signed.pdf", "dsc-not-working");
    assert.equal(uploaded.status, "COMPLETE");
    assert.deepEqual(
      uploaded.signatories.map((s) => [s.confirmed, s.hasSigned]),
      [[true, true]],
    );
  });

  it("with confirmation on: switch, upload, then everyone confirms", async () => {
    const { api, caseId, participantId } = await completeCase(memoryCaseStore(), {
      paperSigningConfirmation: true,
    });
    await api.submitForSigning(caseId);
    await api.prepareSigningPackage(caseId);
    await rejectsWith(
      api.uploadPaperSignedCopy(caseId, pdf, "signed.pdf", "otp-not-received"),
      409,
      "E07044",
    );

    await api.switchToPaperSigning(caseId);
    await api.switchToPaperSigning(caseId); // already on paper: nothing changes
    await rejectsWith(api.resendPaperConfirmation(caseId, participantId), 409, "E07045");
    const uploaded = await api.uploadPaperSignedCopy(caseId, pdf, "signed.pdf", "dsc-not-working");
    assert.equal(uploaded.signingOption, "PHYSICAL");
    assert.ok(uploaded.paperUpload);
    assert.deepEqual(
      uploaded.signatories.map((s) => [s.confirmed, s.hasSigned]),
      [[false, false]],
    );

    await api.resendPaperConfirmation(caseId, participantId);
    await rejectsWith(api.confirmPaperSignature(caseId, participantId, "12"), 400, "E07046");
    await api.confirmPaperSignature(caseId, participantId, "123456");
    const pkg = await api.getSigningPackage(caseId);
    assert.equal(pkg?.status, "COMPLETE");
    assert.deepEqual(
      pkg?.signatories.map((s) => [s.confirmed, s.hasSigned]),
      [[true, true]],
    );
    await rejectsWith(api.confirmPaperSignature(caseId, participantId, "123456"), 409, "E07047");
  });

  it("takes the signed copy as a PDF only, and 'other' only with a note", async () => {
    const { api, caseId } = await completeCase();
    await api.submitForSigning(caseId);
    await api.prepareSigningPackage(caseId);
    await api.switchToPaperSigning(caseId);
    const photo = new Blob(["x"], { type: "image/jpeg" });
    await rejectsWith(api.uploadPaperSignedCopy(caseId, photo, "signed.jpg", "other", "x"), 400);
    await rejectsWith(api.uploadPaperSignedCopy(caseId, pdf, "signed.pdf", "other"), 400);
    await api.uploadPaperSignedCopy(caseId, pdf, "signed.pdf", "other", "The printer was out");
  });

  it("refuses paper once someone has e-signed, and a new round signs digitally again", async () => {
    const { api, caseId, participantId } = await completeCase();
    await api.submitForSigning(caseId);
    await api.prepareSigningPackage(caseId);
    await api.recordSignature(caseId, participantId, "signed-file-1");
    await rejectsWith(api.switchToPaperSigning(caseId), 409, "E07044");

    await api.returnToDraft(caseId, "Signing on paper instead");
    await api.submitForSigning(caseId);
    await api.switchToPaperSigning(caseId);
    assert.equal((await api.prepareSigningPackage(caseId)).signingOption, "PHYSICAL");
    await api.returnToDraft(caseId, "Back to e-signing");
    await api.submitForSigning(caseId);
    assert.notEqual((await api.prepareSigningPackage(caseId)).signingOption, "PHYSICAL");
  });
});
