import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ApiError } from "@/lib/api";

import {
  lockForSigning,
  readyForSigning,
  returnCaseToDraft,
  type SigningCases,
} from "./case-esign";
import type { SigningPackage } from "./types";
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
