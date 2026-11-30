import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { NotIntegratedError } from "@/lib/data/source";

import { needsEntryCheck, signReadiness, type EntryCheck } from "./sign-readiness";
import type { SigningPackage } from "./types";
import type { SigningPackageState } from "./use-signing-package";

// Only presence matters here: an open package means the case was checked and prepared.
const PKG = {} as SigningPackage; // safe: never read, only compared with null

const NONE: SigningPackageState = { status: "ready", pkg: null };
const OPEN: SigningPackageState = { status: "ready", pkg: PKG };
const IDLE: EntryCheck = { status: "idle" };

/** A backend case unless `caseEsign` is false; never a local draft. */
function onCase(caseEsign: boolean, pkg: SigningPackageState, check: EntryCheck) {
  return signReadiness({ caseEsign, localDraft: false, incompleteSteps: [], pkg, check });
}

describe("needsEntryCheck", () => {
  it("checks only a backend case with no signing copy", () => {
    assert.equal(needsEntryCheck(true, NONE), true);
    assert.equal(needsEntryCheck(true, OPEN), false);
    assert.equal(needsEntryCheck(true, { status: "loading" }), false);
    assert.equal(needsEntryCheck(false, NONE), false);
  });
});

describe("signReadiness", () => {
  it("leaves filed cases and scrutiny corrections as they were", () => {
    assert.deepEqual(onCase(false, { status: "idle" }, IDLE), { status: "ready" });
  });

  it("lists the unfinished sections of a draft that never reached the backend", () => {
    const local = { caseEsign: false, localDraft: true, pkg: { status: "idle" } as const };
    assert.deepEqual(
      signReadiness({ ...local, incompleteSteps: ["accused", "cheque"], check: IDLE }),
      { status: "incomplete", steps: ["accused", "cheque"] },
    );
    assert.deepEqual(signReadiness({ ...local, incompleteSteps: [], check: IDLE }), {
      status: "ready",
    });
  });

  it("offers signing once the case has its signing copy (came through Continue to sign)", () => {
    assert.deepEqual(onCase(true, OPEN, IDLE), { status: "ready" });
  });

  it("offers nothing while the package or the check is still being read", () => {
    assert.deepEqual(onCase(true, { status: "loading" }, IDLE), { status: "checking" });
    assert.deepEqual(onCase(true, NONE, IDLE), { status: "checking" });
    assert.deepEqual(onCase(true, NONE, { status: "checking" }), { status: "checking" });
  });

  it("lists what the court still needs when Sign is opened on an incomplete filing", () => {
    const problems = [{ field: "complainants", message: "Add a complainant" }];
    assert.deepEqual(onCase(true, NONE, { status: "invalid", problems }), {
      status: "missing",
      problems,
    });
  });

  it("asks to prepare a complete filing instead of freezing it on arrival", () => {
    assert.deepEqual(onCase(true, NONE, { status: "valid" }), { status: "unprepared" });
  });

  it("reports a check that could not run", () => {
    const error = new Error("offline");
    assert.deepEqual(onCase(true, NONE, { status: "failed", error }), {
      status: "check-failed",
      error,
    });
  });

  it("does not lock signing behind a check the backend does not have", () => {
    const error = new NotIntegratedError("caseFiling.validateCase");
    assert.deepEqual(onCase(true, NONE, { status: "failed", error }), {
      status: "unprepared",
    });
  });

  it("keeps today's behaviour when the package itself could not be read", () => {
    assert.deepEqual(onCase(true, { status: "failed", error: new Error("x") }, IDLE), {
      status: "ready",
    });
  });
});
