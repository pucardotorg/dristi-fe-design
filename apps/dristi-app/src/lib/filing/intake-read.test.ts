import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { blankComplainant, createBlankDraft } from "./blank";
import { SandboxCaseFiling, memoryCaseStore } from "./data/indexeddb";
import {
  CASE_FILE_PREFIX,
  caseFileRef,
  caseFileSource,
  intakeFromCase,
  rivalsInSlot,
} from "./intake-read";
import { complainantBodies } from "./parties";
import { findIntakeSlot } from "./selectors";
import type { Intake } from "./types";

function sandbox() {
  return new SandboxCaseFiling(memoryCaseStore(), async () => ({
    name: "Anjali Nair",
    mobile: "8009460966",
  }));
}

const pdf = (bytes = "x") => new Blob([bytes], { type: "application/pdf" });

function complainant(name: string) {
  const c = blankComplainant();
  c.name = name;
  c.mobile = "9876543210";
  return c;
}

/** A case with two cheques, one notice and its papers, and a complainant with a PoA holder. */
async function filedElsewhere() {
  const api = sandbox();
  const { caseId } = await api.startDraft();

  const scan = async (
    name: string,
    type: "BOUNCED_CHEQUE" | "RETURN_MEMO" | "LEGAL_DEMAND_NOTICE",
  ) => (await api.uploadDocument(caseId, pdf(name), name, type)).caseDocumentId;
  const row = async (type: "CHEQUE" | "RETURN_MEMO" | "LEGAL_DEMAND_NOTICE", doc: string) =>
    (await api.addEvidence(caseId, { evidenceType: type, evidenceInfo: {}, caseDocumentId: doc }))
      .caseEvidenceId;

  const cheque1 = await scan("cheque-1.pdf", "BOUNCED_CHEQUE");
  await row("CHEQUE", cheque1);
  const memo1 = await scan("memo-1.pdf", "RETURN_MEMO");
  await row("RETURN_MEMO", memo1);
  const cheque2 = await scan("cheque-2.jpg", "BOUNCED_CHEQUE");
  await row("CHEQUE", cheque2);
  const notice = await scan("notice.pdf", "LEGAL_DEMAND_NOTICE");
  const noticeRow = await row("LEGAL_DEMAND_NOTICE", notice);
  const dispatch = (
    await api.uploadDocument(caseId, pdf(), "receipt.pdf", "PROOF_OF_DISPATCH", {
      caseEvidenceId: noticeRow,
    })
  ).caseDocumentId;

  const party = await api.addParty(
    caseId,
    "complainants",
    complainantBodies(complainant("Asha Menon"))[0],
  );
  const idProof = (
    await api.uploadDocument(caseId, pdf(), "aadhaar.pdf", "IDENTITY_PROOF", {
      caseParticipantId: party.participantId,
    })
  ).caseDocumentId;
  const holder = await api.addPoaHolder(caseId, {
    person: { name: "Mini Joseph" },
    represented_participant_ids: [party.participantId],
    additional_details: {},
  });
  const holderId = (
    await api.uploadDocument(caseId, pdf(), "holder-pan.pdf", "IDENTITY_PROOF", {
      caseParticipantId: holder.participantId,
    })
  ).caseDocumentId;
  const ledger = (await api.uploadDocument(caseId, pdf(), "ledger.pdf", "PROOF_OF_TRANSACTION"))
    .caseDocumentId;

  return {
    read: await api.getCase(caseId),
    documents: await api.listDocuments(caseId),
    ids: { cheque1, memo1, cheque2, notice, dispatch, idProof, holderId, ledger },
    party: party.participantId,
    holder: holder.participantId,
    noticeRow,
    api,
    caseId,
  };
}

const freshIntake = (): Intake => createBlankDraft("d1").intake;

function slot(intake: Intake, key: string) {
  const found = findIntakeSlot(intake, key);
  assert.ok(found, `slot ${key}`);
  return found;
}

describe("intakeFromCase — the upload checklist from the case", () => {
  it("puts each scan in its cheque's or notice's slot, adding a group per cheque", async () => {
    const { read, documents, ids } = await filedElsewhere();
    const intake = intakeFromCase(read, documents, freshIntake());
    assert.equal(intake.cheques.length, 2);
    assert.equal(slot(intake, "c1f").caseDocumentId, ids.cheque1);
    assert.equal(slot(intake, "c1m").caseDocumentId, ids.memo1);
    assert.equal(slot(intake, "c2f").caseDocumentId, ids.cheque2);
    assert.equal(slot(intake, "c2m").caseDocumentId, undefined);
    assert.equal(slot(intake, "n1dn").caseDocumentId, ids.notice);
  });

  it("puts a notice's papers under it, linked to its row", async () => {
    const { read, documents, ids, noticeRow } = await filedElsewhere();
    const dispatch = slot(intakeFromCase(read, documents, freshIntake()), "n1dp");
    assert.equal(dispatch.caseDocumentId, ids.dispatch);
    assert.equal(dispatch.linkedEvidenceId, noticeRow);
  });

  it("tells a complainant's identity proof from their PoA holder's", async () => {
    const { read, documents, ids, party, holder } = await filedElsewhere();
    const intake = intakeFromCase(read, documents, freshIntake());
    assert.equal(slot(intake, "p1id").caseDocumentId, ids.idProof);
    assert.equal(slot(intake, "p1id").linkedParticipantId, party);
    assert.equal(slot(intake, "p1phid").caseDocumentId, ids.holderId);
    assert.equal(slot(intake, "p1phid").linkedParticipantId, holder);
  });

  it("puts an unlinked proof of transaction in the supporting slot", async () => {
    const { read, documents, ids } = await filedElsewhere();
    assert.equal(
      slot(intakeFromCase(read, documents, freshIntake()), "sl").caseDocumentId,
      ids.ledger,
    );
  });

  it("names the file from the case; its bytes are not in this browser", async () => {
    const { read, documents } = await filedElsewhere();
    const file = slot(intakeFromCase(read, documents, freshIntake()), "c2f").file;
    assert.ok(file);
    assert.equal(file.name, "cheque-2.jpg");
    assert.equal(file.ext, "JPG");
    assert.equal(file.type, "image/jpeg");
    assert.ok(file.id.startsWith(CASE_FILE_PREFIX));
  });

  it("keeps what this browser already holds, and places no document twice", async () => {
    const { read, documents, ids } = await filedElsewhere();
    const local = freshIntake();
    const mine = slot(local, "c1f");
    mine.file = {
      id: "local-file",
      name: "mine.pdf",
      size: 1,
      type: "application/pdf",
      ext: "PDF",
    };
    mine.caseDocumentId = ids.cheque1;
    const intake = intakeFromCase(read, documents, local);
    assert.equal(slot(intake, "c1f").file?.id, "local-file");
    const holding = [intake.cheques, intake.notices, intake.parties]
      .flat()
      .flatMap((g) => g.slots)
      .concat(intake.supporting)
      .filter((s) => s.caseDocumentId === ids.cheque1);
    assert.equal(holding.length, 1);
  });

  it("changes nothing on the device that holds the checklist", async () => {
    const { read, documents } = await filedElsewhere();
    const once = intakeFromCase(read, documents, freshIntake());
    assert.deepEqual(intakeFromCase(read, documents, once), once);
  });
});

describe("intakeFromCase — the case wins", () => {
  const ref = (id: string) => ({
    id,
    name: "mine.pdf",
    size: 1,
    type: "application/pdf",
    ext: "PDF",
  });

  it("empties a slot whose document the case no longer has, and fills it from the case", async () => {
    const { read, documents, ids } = await filedElsewhere();
    const local = freshIntake();
    // Replaced in another browser: this one still names the old copy.
    Object.assign(slot(local, "c1f"), { file: ref("old"), caseDocumentId: "gone" });
    const intake = intakeFromCase(read, documents, local);
    assert.equal(slot(intake, "c1f").caseDocumentId, ids.cheque1);
    assert.ok(slot(intake, "c1f").file?.id.startsWith(CASE_FILE_PREFIX));
  });

  it("keeps a file still uploading or that failed: it is not on the case yet", async () => {
    const { read, documents } = await filedElsewhere();
    const local = freshIntake();
    Object.assign(slot(local, "sl"), { file: ref("uploading"), syncing: true });
    assert.equal(slot(intakeFromCase(read, documents, local), "sl").file?.id, "uploading");
  });

  it("keeps a document saved while the case was being read", async () => {
    const { read, documents } = await filedElsewhere();
    const local = freshIntake();
    Object.assign(slot(local, "sl"), { file: ref("new"), caseDocumentId: "saved-during-read" });
    const intake = intakeFromCase(read, documents, local, { heldAtRead: new Set() });
    assert.equal(slot(intake, "sl").caseDocumentId, "saved-during-read");
  });

  it("places a scan no row points at yet where there is one slot of its kind", async () => {
    const api = sandbox();
    const { caseId } = await api.startDraft();
    const scan = await api.uploadDocument(caseId, pdf(), "cheque.pdf", "BOUNCED_CHEQUE");
    const intake = intakeFromCase(
      await api.getCase(caseId),
      await api.listDocuments(caseId),
      freshIntake(),
    );
    assert.equal(slot(intake, "c1f").caseDocumentId, scan.caseDocumentId);
  });
});

describe("rivalsInSlot — one document per slot", () => {
  type Filed = Awaited<ReturnType<typeof filedElsewhere>>;
  type UploadArgs = Parameters<Filed["api"]["uploadDocument"]>;

  /** The case filed elsewhere, then a second upload into one of its slots. */
  async function withSecondUpload(type: UploadArgs[3], meta?: (filed: Filed) => UploadArgs[4]) {
    const filed = await filedElsewhere();
    const second = await filed.api.uploadDocument(
      filed.caseId,
      pdf(),
      "again.pdf",
      type,
      meta?.(filed),
    );
    return {
      ...filed,
      read: await filed.api.getCase(filed.caseId),
      documents: await filed.api.listDocuments(filed.caseId),
      intake: intakeFromCase(filed.read, filed.documents, freshIntake()),
      keep: second.caseDocumentId,
    };
  }

  it("names the other copy linked to the same party, not their PoA holder's", async () => {
    const { read, documents, intake, keep, ids } = await withSecondUpload(
      "IDENTITY_PROOF",
      (filed) => ({ caseParticipantId: filed.party }),
    );
    assert.deepEqual(rivalsInSlot(read, documents, intake, "p1id", keep), [ids.idProof]);
  });

  it("names a notice's other paper of the same kind", async () => {
    const { read, documents, intake, keep, ids } = await withSecondUpload(
      "PROOF_OF_DISPATCH",
      (filed) => ({ caseEvidenceId: filed.noticeRow }),
    );
    assert.deepEqual(rivalsInSlot(read, documents, intake, "n1dp", keep), [ids.dispatch]);
  });

  it("names the scan a cheque's row points at, and never another cheque's", async () => {
    const { read, documents, intake, keep, ids } = await withSecondUpload("BOUNCED_CHEQUE");
    assert.deepEqual(rivalsInSlot(read, documents, intake, "c1f", keep), [ids.cheque1]);
  });

  it("names the other unlinked document where there is one slot of its kind", async () => {
    const { read, documents, intake, keep, ids } = await withSecondUpload("PROOF_OF_TRANSACTION");
    assert.deepEqual(rivalsInSlot(read, documents, intake, "sl", keep), [ids.ledger]);
  });
});

describe("the document stream", () => {
  it("streams back the file uploaded, and lists the document without it", async () => {
    const api = sandbox();
    const { caseId } = await api.startDraft();
    const sent = pdf("the bytes");
    const { caseDocumentId } = await api.uploadDocument(
      caseId,
      sent,
      "a.pdf",
      "PROOF_OF_TRANSACTION",
    );
    const back = await api.getDocumentFile(caseId, caseDocumentId);
    assert.equal(await back.text(), "the bytes");
    const [listed] = await api.listDocuments(caseId);
    assert.equal("file" in listed, false);
    await assert.rejects(api.getDocumentFile(caseId, "no-such-document"));
  });
});

describe("caseFileSource", () => {
  const ref = (id: string) => ({ id, name: "a.pdf", size: 1, type: "application/pdf", ext: "PDF" });

  it("reads a file saved on the case from its document", () => {
    const draft = createBlankDraft("d1");
    draft.caseId = "case-1";
    Object.assign(slot(draft.intake, "sl"), { file: ref("local-1"), caseDocumentId: "doc-1" });
    assert.deepEqual(caseFileSource(draft, "local-1"), {
      caseId: "case-1",
      caseDocumentId: "doc-1",
    });
    // Read back from the case: the file names its document.
    assert.deepEqual(caseFileSource(draft, `${CASE_FILE_PREFIX}doc-2`), {
      caseId: "case-1",
      caseDocumentId: "doc-2",
    });
  });

  it("reads a file not on the case yet from this browser", () => {
    const draft = createBlankDraft("d1");
    draft.caseId = "case-1";
    Object.assign(slot(draft.intake, "sl"), { file: ref("uploading"), syncing: true });
    assert.equal(caseFileSource(draft, "uploading"), null);
    draft.caseId = undefined;
    assert.equal(caseFileSource(draft, `${CASE_FILE_PREFIX}doc-2`), null);
  });
});

describe("caseFileRef", () => {
  it("reads a name with no extension", () => {
    const ref = caseFileRef({
      case_document_id: "d",
      document_type: "OTHER_SUPPORTING_DOCUMENT",
      case_participant_id: null,
      case_evidence_id: null,
      file_name: "scan",
      file_size: 10,
      is_digital: null,
      display_name: null,
    });
    assert.equal(ref.ext, "");
    assert.equal(ref.type, "");
  });
});
