import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ApiError } from "@/lib/api";

import { blankComplainant, createBlankDraft } from "./blank";
import {
  applySigningPackage,
  leavingSignAsks,
  mySignatories,
  nextSignature,
  clearEarlierRound,
  markFiledFromCase,
  recordSigningRound,
  signedSlots,
  signsAgain,
  signingFailure,
  signsOnBackend,
  slotFor,
  toSigningPackage,
  voidedSlots,
} from "./signing-package";
import type { FilingDraft, SigningPackage, UserProfile } from "./types";

const PROFILE: UserProfile = {
  role: null,
  name: "Asha Menon",
  mobile: "+919876543210",
  email: "",
  barNumber: "",
};

/** Two complainants: Asha signs for herself; Ravi's PoA holder signs for him. */
function draft(): FilingDraft {
  const d = createBlankDraft("d1");
  const asha = { ...blankComplainant(), id: "c1", name: "Asha", mobile: "9876543210" };
  asha.caseParticipantIds = ["p-asha"];
  const ravi = {
    ...blankComplainant(),
    id: "c2",
    name: "Ravi",
    mobile: "9000000001",
    poa: "yes" as const,
  };
  ravi.poaHolder = { ...ravi.poaHolder, name: "Suresh", mobile: "9000000002" };
  ravi.caseParticipantIds = ["p-ravi"];
  ravi.savedPoaHolder = {
    participantId: "p-suresh",
    mandateIds: ["m1"],
    forParticipantId: "p-ravi",
    body: "{}",
  };
  d.complainants = [asha, ravi];
  return d;
}

function pkg(signed: string[] = []): SigningPackage {
  const ids = ["p-asha", "p-ravi", "p-suresh"];
  return {
    caseId: "case-1",
    signingRound: 1,
    status: "OPEN",
    complaintFileId: "f0",
    signingFileId: "f0",
    currentFileId: "f0",
    pageCount: 6,
    affidavitPage: 6,
    signatories: ids.map((id) => ({
      caseParticipantId: id,
      name: id,
      label: id,
      hasSigned: signed.includes(id),
    })),
    placeholders: ids.map((id, i) => ({
      caseParticipantId: id,
      page: 6,
      x: 48 + i,
      y: 140,
      width: 240,
      height: 60,
      signerName: id,
      reason: id,
    })),
  };
}

describe("toSigningPackage", () => {
  it("reads the backend's package", () => {
    const read = toSigningPackage({
      case_id: "case-1",
      signing_round: 1,
      status: "OPEN",
      current_file_id: "f1",
      affidavit_page: 6,
      signatories: [
        { case_participant_id: "p1", name: "A", label: "Complainant 1", has_signed: false },
      ],
      signature_placeholders: [
        {
          case_participant_id: "p1",
          page: 6,
          x: 48,
          y: 140,
          width: 240,
          height: 60,
          signer_name: "A",
          reason: "Complainant 1",
        },
        { page: 1 },
      ],
    });
    assert.equal(read.currentFileId, "f1");
    assert.deepEqual(read.signatories, [
      { caseParticipantId: "p1", name: "A", label: "Complainant 1", hasSigned: false },
    ]);
    assert.equal(read.placeholders.length, 1, "a row without a participant is left out");
    assert.equal(read.placeholders[0].signerName, "A");
  });

  it("refuses a body with no current file", () => {
    assert.throws(() => toSigningPackage({ case_id: "case-1" }));
  });

  it("reads a round signed on paper: the upload and each confirmation", () => {
    const read = toSigningPackage({
      case_id: "case-1",
      current_file_id: "scan",
      signing_option: "PHYSICAL",
      physical_upload: { uploaded_at: "2026-12-14T10:00:00Z", reason: "OTHER" },
      signatories: [
        { case_participant_id: "p1", name: "A", label: "Complainant 1", confirmed: true },
        { case_participant_id: "p2", name: "B", label: "Complainant 2", confirmed: false },
      ],
    });
    assert.equal(read.signingOption, "PHYSICAL");
    assert.deepEqual(read.paperUpload, { uploadedAt: "2026-12-14T10:00:00Z" });
    assert.deepEqual(
      read.signatories.map((s) => s.confirmed),
      [true, false],
    );
  });

  it("reads a digital round with no upload", () => {
    const read = toSigningPackage({
      case_id: "case-1",
      current_file_id: "f1",
      signing_option: "DIGITAL",
      physical_upload: null,
      signatories: [{ case_participant_id: "p1", has_signed: false, confirmed: null }],
    });
    assert.equal(read.signingOption, "DIGITAL");
    assert.equal(read.paperUpload, null);
    assert.equal(read.signatories[0].confirmed, undefined);
  });
});

describe("who signs", () => {
  it("maps participants to the roster's complainant slots, PoA holder included", () => {
    assert.equal(slotFor(draft(), "p-asha"), "sig-c-c1");
    assert.equal(slotFor(draft(), "p-suresh"), "sig-c-c2");
    assert.equal(slotFor(draft(), "p-unknown"), null);
  });

  it("finds the signed-in person by the mobile given for them", () => {
    assert.deepEqual(
      mySignatories(pkg(), draft(), PROFILE).map((s) => s.caseParticipantId),
      ["p-asha"],
    );
    const suresh = { ...PROFILE, mobile: "9000000002" };
    assert.deepEqual(
      mySignatories(pkg(), draft(), suresh).map((s) => s.caseParticipantId),
      ["p-suresh"],
    );
  });

  it("makes nobody 'you' by default", () => {
    const advocate = { ...PROFILE, mobile: "9111111111" };
    assert.deepEqual(mySignatories(pkg(), draft(), advocate), []);
    assert.equal(nextSignature(pkg(), draft(), advocate), null);
    assert.deepEqual(mySignatories(pkg(), draft(), null), []);
  });

  it("prefers the backend's own marking when it sends one", () => {
    const marked = pkg();
    marked.signatories = marked.signatories.map((s) => ({
      ...s,
      isMe: s.caseParticipantId === "p-ravi",
    }));
    assert.deepEqual(
      mySignatories(marked, draft(), PROFILE).map((s) => s.caseParticipantId),
      ["p-ravi"],
    );
  });

  it("returns the next unsigned box, and none once signed", () => {
    const next = nextSignature(pkg(), draft(), PROFILE);
    assert.equal(next?.placeholder.caseParticipantId, "p-asha");
    assert.equal(nextSignature(pkg(["p-asha"]), draft(), PROFILE), null);
  });
});

describe("signedSlots", () => {
  it("marks a slot only when all its signatories have signed", () => {
    assert.deepEqual(signedSlots(draft(), pkg(["p-asha", "p-ravi"])), ["sig-c-c1"]);
    assert.deepEqual(signedSlots(draft(), pkg(["p-asha", "p-ravi", "p-suresh"])), [
      "sig-c-c1",
      "sig-c-c2",
    ]);
  });
});

describe("voidedSlots", () => {
  const at = "2026-11-24T10:00:00.000Z";

  it("voids e-sign marks the package no longer shows (a new round)", () => {
    const d = draft();
    d.sign.signed["sig-c-c1"] = { at, with: "aadhaar" };
    assert.deepEqual(voidedSlots(d, pkg()), ["sig-c-c1"]);
    assert.deepEqual(voidedSlots(d, pkg(["p-asha"])), []);
  });

  it("leaves signatures made another way, and slots the package does not cover", () => {
    const d = draft();
    d.sign.signed["sig-c-c1"] = { at, with: "paper" };
    d.sign.signed["sig-a-adv1"] = { at, with: "aadhaar" };
    assert.deepEqual(voidedSlots(d, pkg()), []);
  });
});

describe("applySigningPackage", () => {
  const at = "2026-12-07T10:00:00.000Z";

  it("records how a signature made in this window was signed", () => {
    const d = draft();
    applySigningPackage(d, pkg(["p-asha"]), at, "dsc");
    assert.deepEqual(d.sign.signed["sig-c-c1"], { at, with: "dsc" });
  });

  it("marks the package's signatures on a draft that has none (another device)", () => {
    const d = draft();
    assert.equal(applySigningPackage(d, pkg(["p-asha"]), at), true);
    assert.deepEqual(d.sign.signed, { "sig-c-c1": { at, with: "aadhaar" } });
    assert.equal(d.sign.mode, "digital");
    assert.equal(d.sign.requestedAt, at);
  });

  it("keeps a mark already made, and changes nothing when the draft matches", () => {
    const d = draft();
    const earlier = "2026-12-01T09:00:00.000Z";
    d.sign.signed["sig-c-c1"] = { at: earlier, with: "aadhaar" };
    d.sign.requestedAt = earlier;
    assert.equal(applySigningPackage(d, pkg(["p-asha"]), at), false);
    assert.equal(d.sign.signed["sig-c-c1"].at, earlier);
  });

  it("marks a round signed on paper as paper, whatever made the last change", () => {
    const d = draft();
    const paper = { ...pkg(["p-asha"]), signingOption: "PHYSICAL" as const };
    assert.equal(applySigningPackage(d, paper, at), true);
    assert.deepEqual(d.sign.signed, { "sig-c-c1": { at, with: "paper" } });
    assert.equal(d.sign.mode, "upload");
  });

  it("clears marks a new round no longer has, and the request with the last of them", () => {
    const d = draft();
    d.sign.signed["sig-c-c1"] = { at, with: "aadhaar" };
    d.sign.requestedAt = at;
    assert.equal(applySigningPackage(d, pkg(), at), true);
    assert.deepEqual(d.sign.signed, {});
    assert.equal(d.sign.requestedAt, null);
  });
});

describe("leavingSignAsks", () => {
  it("asks once someone has signed", () => {
    assert.equal(leavingSignAsks({ anySigned: true, requested: true, backendCase: true }), true);
    assert.equal(leavingSignAsks({ anySigned: true, requested: false, backendCase: false }), true);
  });

  it("asks on the backend case once it is locked for signing", () => {
    assert.equal(
      leavingSignAsks({ anySigned: false, requested: false, backendCase: true, locked: true }),
      true,
    );
  });

  it("lets a backend case that is not locked go without asking", () => {
    assert.equal(
      leavingSignAsks({ anySigned: false, requested: true, backendCase: true, locked: false }),
      false,
    );
    assert.equal(leavingSignAsks({ anySigned: false, requested: false, backendCase: true }), false);
  });

  it("asks off the backend once requests have gone out", () => {
    assert.equal(leavingSignAsks({ anySigned: false, requested: true, backendCase: false }), true);
    assert.equal(
      leavingSignAsks({ anySigned: false, requested: false, backendCase: false }),
      false,
    );
  });
});

describe("signsOnBackend", () => {
  it("signs on the backend once the draft is saved there", () => {
    assert.equal(signsOnBackend({ caseId: "case-1", status: "draft" }), true);
  });

  it("keeps a local draft, a scrutiny correction and a filed case off the backend", () => {
    assert.equal(signsOnBackend({ status: "draft" }), false);
    assert.equal(
      signsOnBackend({
        caseId: "case-1",
        status: "draft",
        scrutinyReturn: { resubmittedAt: null },
      }),
      false,
    );
    assert.equal(signsOnBackend({ caseId: "case-1", status: "filed" }), false);
  });
});

describe("signingFailure", () => {
  const http = (status: number, code: string | null = null) =>
    new ApiError({ kind: "http", status, message: "x", code });

  it("reads the registered codes", () => {
    assert.equal(signingFailure(http(409, "E07039")), "in-progress");
    assert.equal(signingFailure(http(409, "E03011")), "in-progress");
    assert.equal(signingFailure(http(400, "E07038")), "stale-copy");
    assert.equal(signingFailure(http(503, "E03026")), "unavailable");
    assert.equal(signingFailure(http(403, "E03005")), "not-permitted");
  });

  it("reads an ended sign-in before any 403 (dristi-fe-develop#102)", () => {
    assert.equal(signingFailure(http(403, "E00102")), "session-ended");
    assert.equal(signingFailure(http(403, "E00103")), "session-ended");
    assert.equal(signingFailure(http(403, "E00104")), "not-permitted");
  });

  it("reads the DSC completion's codes", () => {
    assert.equal(signingFailure(http(400, "E03028")), "unavailable");
    // A 403, but its own reason rather than the generic "not permitted".
    assert.equal(signingFailure(http(403, "E03032")), "certificate-not-permitted");
    assert.equal(signingFailure(http(400, "E03029")), "signature-mismatch");
    assert.equal(signingFailure(http(400, "E03030")), "signature-mismatch");
    assert.equal(signingFailure(http(400, "E03031")), "signature-mismatch");
    assert.equal(signingFailure(http(400, "E03014")), "too-late");
  });

  it("falls back to the status, then to other", () => {
    assert.equal(signingFailure(http(401)), "session-ended");
    assert.equal(signingFailure(http(403)), "not-permitted");
    assert.equal(signingFailure(new ApiError({ kind: "network", message: "x" })), "unreachable");
    assert.equal(signingFailure(new Error("x")), "other");
  });
});

describe("signing again after scrutiny", () => {
  const RESIGN = { status: "PENDING_SIGN", filed_at: "2026-12-01T10:00:00Z" };

  /** A draft whose earlier round is complete here: both signed, Asha's oath in. */
  function signedEarlier(): FilingDraft {
    const d = draft();
    d.sign.requestedAt = "2026-11-30T10:00:00Z";
    d.sign.signed = {
      "sig-c-c1": { at: "2026-11-30T11:00:00Z", with: "aadhaar" },
      "sig-c-c2": { at: "2026-11-30T12:00:00Z", with: "paper" },
    };
    d.sign.oaths = { "sig-c-c1": { at: "2026-11-30T11:05:00Z", video: null } };
    return d;
  }

  /** The same draft, paid and filed in this browser. */
  function filedHere(): FilingDraft {
    const d = signedEarlier();
    d.status = "filed";
    d.filedAt = "2026-12-01T10:00:00Z";
    d.sign.paid = true;
    d.sign.paidAt = "2026-12-01T10:00:00Z";
    d.sign.paidAmount = 1200;
    d.sign.paymentRef = "GRN1";
    return d;
  }

  it("is a case back in signing or payment that keeps its filing date", () => {
    assert.equal(signsAgain(RESIGN), true);
    assert.equal(signsAgain({ status: "PENDING_PAYMENT", filed_at: RESIGN.filed_at }), true);
    assert.equal(signsAgain({ status: "PENDING_PAYMENT", filed_at: null }), false);
    assert.equal(signsAgain({ status: "PENDING_SIGN", filed_at: null }), false);
    assert.equal(signsAgain({ status: "PENDING_SIGN" }), false);
    assert.equal(signsAgain({ status: "UNDER_SCRUTINY", filed_at: RESIGN.filed_at }), false);
  });

  it("reopens a draft filed here when the case has no package yet", () => {
    const d = filedHere();
    assert.equal(clearEarlierRound(d, null), true);
    assert.equal(d.status, "draft");
    assert.equal(d.filedAt, null);
    assert.deepEqual(d.sign.signed, {});
    assert.equal(d.sign.requestedAt, null);
    // The first round's court fee still counts, and its receipt shows once filed again.
    assert.equal(d.sign.paid, true);
    assert.equal(d.sign.paymentRef, "GRN1");
    assert.deepEqual(Object.keys(d.sign.oaths), ["sig-c-c1"]);
    assert.equal(signsOnBackend({ ...d, caseId: "case-1" }), true);
  });

  it("clears signatures from an earlier round paid in another browser", () => {
    const d = signedEarlier();
    assert.equal(clearEarlierRound(d, null), true);
    assert.deepEqual(d.sign.signed, {});
  });

  it("clears a signed copy and confirmations left with no package", () => {
    const d = draft();
    d.sign.mode = "upload";
    d.sign.confirmed = { "sig-c-c1": { mobileTail: "3210", at: "2026-11-30T11:00:00Z" } };
    assert.equal(clearEarlierRound(d, null), true);
    assert.deepEqual(d.sign.confirmed, {});
    assert.equal(d.sign.mode, "digital");
  });

  it("leaves a draft with nothing from an earlier round, so a choice made now stays", () => {
    const d = draft();
    d.sign.mode = "upload";
    assert.equal(clearEarlierRound(d, null), false);
    assert.equal(d.sign.mode, "upload");
  });

  /** Round 2's package: the round after the correction. */
  const round2 = (signed: string[] = []): SigningPackage => ({ ...pkg(signed), signingRound: 2 });

  it("with a new round's package, clears everything the earlier round left", () => {
    // Round 1 on paper, sent, with a copy, confirmations and an advocate's mark (a slot
    // the package does not cover).
    const d = filedHere();
    d.sign.mode = "upload";
    d.sign.signedCopy = {
      id: "copy-1",
      name: "signed.pdf",
      size: 1,
      type: "application/pdf",
      ext: "PDF",
    };
    d.sign.confirmed = { "sig-c-c1": { mobileTail: "3210", at: "2026-11-30T11:00:00Z" } };
    d.sign.signed["sig-a-adv1"] = { at: "2026-11-30T12:30:00Z", with: "aadhaar" };
    d.sign.signingRound = 1;
    assert.equal(clearEarlierRound(d, round2()), true);
    assert.deepEqual(d.sign.signed, {});
    assert.equal(d.sign.requestedAt, null);
    assert.equal(d.sign.mode, "digital");
    assert.equal(d.sign.signedCopy, null);
    assert.deepEqual(d.sign.confirmed, {});
    assert.equal(d.status, "draft");
    assert.equal(d.sign.signingRound, 2);
    assert.equal(d.sign.paid, true, "the first round's fee still counts");
  });

  it("treats a draft that never noted a round as an earlier one", () => {
    const d = signedEarlier();
    assert.equal(clearEarlierRound(d, round2(["p-asha"])), true);
    assert.deepEqual(d.sign.signed, {});
    assert.equal(d.sign.requestedAt, null);
    // The package's own signatures come back once it is applied.
    applySigningPackage(d, round2(["p-asha"]), "2026-12-10T10:00:00Z");
    assert.deepEqual(Object.keys(d.sign.signed), ["sig-c-c1"]);
  });

  it("keeps the choices made in this round once the round is noted", () => {
    const d = draft();
    d.sign.mode = "upload";
    d.sign.requestedAt = "2026-12-10T09:00:00Z";
    assert.equal(recordSigningRound(d, round2()), true);
    assert.equal(recordSigningRound(d, round2()), false);
    assert.equal(clearEarlierRound(d, round2()), false);
    assert.equal(d.sign.mode, "upload");
    assert.equal(d.sign.requestedAt, "2026-12-10T09:00:00Z");
  });

  it("reopens a draft noted for a round when the case has no package any more", () => {
    const d = draft();
    d.sign.signingRound = 2;
    assert.equal(clearEarlierRound(d, null), true);
    assert.equal(d.sign.signingRound, undefined);
  });

  it("lets a stale filed draft pay a fee the correction raised", () => {
    // The last signature moved the case to PENDING_PAYMENT; this browser never saw round 2.
    const owing = { status: "PENDING_PAYMENT", filed_at: RESIGN.filed_at };
    assert.equal(signsAgain(owing), true);
    const d = filedHere();
    const everyoneSigned = round2(["p-asha", "p-ravi", "p-suresh"]);
    assert.equal(clearEarlierRound(d, everyoneSigned), true);
    applySigningPackage(d, everyoneSigned, "2026-12-10T10:00:00Z");
    assert.equal(d.status, "draft", "not filed, so Sign offers the fee");
    assert.deepEqual(Object.keys(d.sign.signed).sort(), ["sig-c-c1", "sig-c-c2"]);
    assert.equal(markFiledFromCase(d, owing), false);
  });

  it("marks the draft filed once the backend has filed the case, with no payment here", () => {
    const d = signedEarlier();
    assert.equal(
      markFiledFromCase(d, { status: "UNDER_SCRUTINY", filed_at: RESIGN.filed_at }),
      true,
    );
    assert.equal(d.status, "filed");
    assert.equal(d.filedAt, RESIGN.filed_at);
    assert.equal(
      markFiledFromCase(d, { status: "UNDER_SCRUTINY", filed_at: RESIGN.filed_at }),
      false,
    );
  });

  it("does not mark filed while the case is still being signed, paid or corrected", () => {
    for (const status of [
      "PENDING_SIGN",
      "PENDING_PAYMENT",
      "PENDING_CORRECTION",
      "DRAFT_IN_PROGRESS",
    ]) {
      const d = signedEarlier();
      assert.equal(markFiledFromCase(d, { status, filed_at: RESIGN.filed_at }), false, status);
      assert.equal(d.status, "draft");
    }
  });
});
