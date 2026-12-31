import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ApiError } from "@/lib/api";

import { DscAgentError } from "@/lib/esign/dsc-agent";
import type { EsignTransaction, SigningRequest } from "@/lib/esign/types";

import {
  draftForCase,
  lockForSigning,
  readyForSigning,
  returnCaseToDraft,
  signCaseWithDsc,
  type DscAttempt,
  type SigningCases,
} from "./case-esign";
import { createBlankDraft } from "./blank";
import { lockForPaperSigning, paperProgress, type PaperSigningCases } from "./case-paper-signing";
import type { FilingDraft, SigningPackage } from "./types";
import type { ValidationResult } from "./validation";

const PACKAGE: SigningPackage = {
  caseId: "case-1",
  signingRound: 1,
  status: "OPEN",
  complaintFileId: "file-c",
  signingFileId: "file-s",
  currentFileId: "file-s",
  pageCount: 3,
  affidavitPage: 3,
  signatories: [],
  placeholders: [],
};

/** A stand-in case API recording the calls made, in order. */
function fakeCases({
  open = null,
  validation = { isValid: true, errors: [] },
  submitError,
}: {
  open?: SigningPackage | null;
  validation?: ValidationResult;
  submitError?: unknown;
} = {}) {
  const calls: string[] = [];
  const cases: SigningCases = {
    async getSigningPackage() {
      calls.push("package");
      return open;
    },
    async validateCase() {
      calls.push("validate");
      return validation;
    },
    async submitForSigning() {
      calls.push("submit");
      if (submitError) throw submitError;
    },
    async prepareSigningPackage() {
      calls.push("prepare");
      return PACKAGE;
    },
  };
  return { cases, calls };
}

describe("readyForSigning", () => {
  it("only checks a complete filing: nothing is locked or created", async () => {
    const { cases, calls } = fakeCases();
    assert.deepEqual(await readyForSigning("case-1", { cases }), { kind: "ready" });
    assert.deepEqual(calls, ["validate"]);
  });

  it("lists what is missing when the filing is incomplete", async () => {
    const problems = [{ field: "cheque.amount", message: "Cheque amount is required" }];
    const { cases, calls } = fakeCases({ validation: { isValid: false, errors: problems } });
    assert.deepEqual(await readyForSigning("case-1", { cases }), {
      kind: "incomplete",
      problems,
    });
    assert.deepEqual(calls, ["validate"]);
  });
});

describe("lockForSigning", () => {
  it("goes on with the copy a locked case has already", async () => {
    const { cases, calls } = fakeCases({ open: PACKAGE });
    assert.equal(await lockForSigning("case-1", { cases }), PACKAGE);
    assert.deepEqual(calls, ["package"]);
  });

  it("locks the case, then creates the copy", async () => {
    const { cases, calls } = fakeCases();
    assert.equal(await lockForSigning("case-1", { cases }), PACKAGE);
    assert.deepEqual(calls, ["package", "submit", "prepare"]);
  });

  it("creates the copy when the case was locked already (E07004)", async () => {
    const locked = new ApiError({ kind: "http", status: 409, message: "x", code: "E07004" });
    const { cases, calls } = fakeCases({ submitError: locked });
    assert.equal(await lockForSigning("case-1", { cases }), PACKAGE);
    assert.deepEqual(calls, ["package", "submit", "prepare"]);
  });

  it("passes any other locking failure on, without creating a copy", async () => {
    const failure = new ApiError({ kind: "http", status: 400, message: "x", code: "E07005" });
    const { cases, calls } = fakeCases({ submitError: failure });
    await assert.rejects(lockForSigning("case-1", { cases }), failure);
    assert.deepEqual(calls, ["package", "submit"]);
  });
});

describe("returnCaseToDraft", () => {
  const refusing = (error: unknown) => ({
    async returnToDraft() {
      throw error;
    },
  });
  const http = (status: number, code: string | null = null) =>
    new ApiError({ kind: "http", status, message: "x", code });

  it("returns the case", async () => {
    assert.equal(await returnCaseToDraft("case-1", { async returnToDraft() {} }), "returned");
  });

  it("says when the sign-in has ended, whatever the status", async () => {
    assert.equal(await returnCaseToDraft("case-1", refusing(http(401))), "session-ended");
    assert.equal(await returnCaseToDraft("case-1", refusing(http(403, "E00102"))), "session-ended");
    assert.equal(await returnCaseToDraft("case-1", refusing(http(403, "E00103"))), "session-ended");
  });

  it("keeps someone signing and every other refusal as they were", async () => {
    assert.equal(
      await returnCaseToDraft("case-1", refusing(http(409, "E07039"))),
      "someone-signing",
    );
    assert.equal(await returnCaseToDraft("case-1", refusing(http(403))), "failed");
    assert.equal(await returnCaseToDraft("case-1", refusing(http(403, "E00104"))), "failed");
  });
});

describe("signCaseWithDsc", () => {
  const request: SigningRequest = {
    transactionId: "txn-1",
    expiresAt: "",
    url: "http://localhost:1620/sign",
    method: "POST",
    fields: { digest: "ab", transaction_id: "txn-1" },
    completion: "CLIENT_SIGNATURE",
  };
  const attempt: DscAttempt = { caseId: "case-1", request, participantId: "p-1" };
  const transaction = (patch: Partial<EsignTransaction> = {}): EsignTransaction => ({
    transactionId: "txn-1",
    status: "SUCCESS",
    entityType: "CASE_FILING",
    entityId: "case-1",
    sourceFileId: "file-s",
    signedFileId: "file-signed",
    failureCode: null,
    failureMessage: null,
    ...patch,
  });

  /** Stand-ins for the utility, the e-sign API and the case API, recording calls in order. */
  function fakes({
    agentError,
    completed = transaction(),
  }: { agentError?: unknown; completed?: EsignTransaction } = {}) {
    const calls: string[] = [];
    const esign = {
      async signWithDscAgent(r: SigningRequest) {
        calls.push(`agent:${r.transactionId}`);
        if (agentError) throw agentError;
        return "PKCS7";
      },
      async completeSigning(id: string, pkcs7: string) {
        calls.push(`complete:${id}:${pkcs7}`);
        return completed;
      },
    };
    const cases = {
      async recordSignature(caseId: string, participantId: string, fileId: string) {
        calls.push(`record:${caseId}:${participantId}:${fileId}`);
      },
    };
    return { esign, cases, calls };
  }

  it("signs on this computer, completes on the backend, then records it on the case", async () => {
    const { esign, cases, calls } = fakes();
    assert.equal(await signCaseWithDsc(attempt, { esign, cases }), true);
    assert.deepEqual(calls, [
      "agent:txn-1",
      "complete:txn-1:PKCS7",
      "record:case-1:p-1:file-signed",
    ]);
  });

  it("records nothing when the backend did not end the attempt signed", async () => {
    const { esign, cases, calls } = fakes({
      completed: transaction({ status: "FAILURE", signedFileId: null }),
    });
    assert.equal(await signCaseWithDsc(attempt, { esign, cases }), false);
    assert.deepEqual(calls, ["agent:txn-1", "complete:txn-1:PKCS7"]);
  });

  it("stops at the utility when it gives no signature", async () => {
    const failure = new DscAgentError({ kind: "failed", message: "Wrong PIN" });
    const { esign, cases, calls } = fakes({ agentError: failure });
    await assert.rejects(signCaseWithDsc(attempt, { esign, cases }), failure);
    assert.deepEqual(calls, ["agent:txn-1"]);
  });
});

describe("draftForCase", () => {
  /** A browser's drafts: `listDrafts` shows only the signed-in person's, `getDraft` any. */
  function store(all: FilingDraft[], listed: FilingDraft[] = all) {
    return {
      getDraft: async (id: string) => all.find((d) => d.id === id) ?? null,
      listDrafts: async () => listed,
    };
  }
  function onCase(id: string, caseId: string): FilingDraft {
    const d = createBlankDraft(id);
    d.caseId = caseId;
    return d;
  }

  it("finds the draft named by the case id that another person started in this browser", async () => {
    // The filer started it; a co-complainant is signed in, so their list leaves it out.
    const filers = onCase("case-1", "case-1");
    const found = await draftForCase("case-1", store([filers], []));
    assert.equal(found?.id, "case-1");
  });

  it("falls back to the signed-in person's drafts for one named otherwise", async () => {
    const mine = onCase("local-7", "case-1");
    const found = await draftForCase("case-1", store([mine]));
    assert.equal(found?.id, "local-7");
  });

  it("does not take a draft that only shares the id but is on another case", async () => {
    const other = onCase("case-1", "case-2");
    assert.equal(await draftForCase("case-1", store([other], [])), null);
  });

  it("finds nothing without a case id, or with no draft for it", async () => {
    assert.equal(await draftForCase("", store([onCase("x", "x")])), null);
    assert.equal(await draftForCase("case-9", store([])), null);
  });
});

describe("lockForPaperSigning", () => {
  const ON_PAPER: SigningPackage = { ...PACKAGE, signingOption: "PHYSICAL", paperUpload: null };

  /** The stand-in case API, with the switch to paper; reads the package back as switched. */
  function paperCases(open: SigningPackage | null) {
    const { cases, calls } = fakeCases({ open });
    let switched = false;
    const paper: PaperSigningCases = {
      ...cases,
      async getSigningPackage(caseId) {
        const pkg = await cases.getSigningPackage(caseId);
        return switched ? ON_PAPER : pkg;
      },
      async switchToPaperSigning() {
        calls.push("switch");
        switched = true;
      },
    };
    return { cases: paper, calls };
  }

  it("locks the case, makes the copy, then switches the round to paper", async () => {
    const { cases, calls } = paperCases(null);
    assert.equal(await lockForPaperSigning("case-1", { cases }), ON_PAPER);
    assert.deepEqual(calls, ["package", "submit", "prepare", "switch", "package"]);
  });

  it("leaves a round already on paper as it is", async () => {
    const { cases, calls } = paperCases(ON_PAPER);
    assert.equal(await lockForPaperSigning("case-1", { cases }), ON_PAPER);
    assert.deepEqual(calls, ["package"]);
  });
});

describe("paperProgress", () => {
  const signer = (id: string, confirmed: boolean | null) => ({
    caseParticipantId: id,
    name: id,
    label: id,
    hasSigned: false,
    confirmed,
  });

  it("is complete only once a copy is up and every signatory confirmed it", () => {
    assert.deepEqual(paperProgress(null), {
      uploaded: false,
      confirmed: 0,
      total: 0,
      complete: false,
    });
    const waiting: SigningPackage = {
      ...PACKAGE,
      signingOption: "PHYSICAL",
      paperUpload: { uploadedAt: "2026-12-14T10:00:00Z" },
      signatories: [signer("a", true), signer("b", false)],
    };
    assert.deepEqual(paperProgress(waiting), {
      uploaded: true,
      confirmed: 1,
      total: 2,
      complete: false,
    });
    const done = { ...waiting, signatories: [signer("a", true), signer("b", true)] };
    assert.equal(paperProgress(done).complete, true);
    assert.equal(paperProgress({ ...done, paperUpload: null }).complete, false);
  });
});
