import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { NotIntegratedError } from "@/lib/data/source";

import { createBlankDraft } from "./blank";
import { needsEntryCheck, signReadiness, signStepLocked, type EntryCheck } from "./sign-readiness";
import type { SigningPackage } from "./types";
import type { SigningPackageState } from "./use-signing-package";

// Only presence matters here: an open package means the case was checked and prepared.
const PKG = {} as SigningPackage; // safe: never read, only compared with null

const NONE: SigningPackageState = { status: "ready", pkg: null };
const OPEN: SigningPackageState = { status: "ready", pkg: PKG };
const IDLE: EntryCheck = { status: "idle" };

describe("needsEntryCheck", () => {
  it("checks only a backend case with no signing copy", () => {
    assert.equal(needsEntryCheck(true, NONE), true);
    assert.equal(needsEntryCheck(true, OPEN), false);
    assert.equal(needsEntryCheck(true, { status: "loading" }), false);
    assert.equal(needsEntryCheck(false, NONE), false);
  });
});

describe("signReadiness", () => {
  it("leaves drafts that never reached the backend as they were", () => {
    assert.deepEqual(signReadiness(false, { status: "idle" }, IDLE), { status: "ready" });
  });

  it("offers signing once the case has its signing copy (came through Continue to sign)", () => {
    assert.deepEqual(signReadiness(true, OPEN, IDLE), { status: "ready" });
  });

  it("offers nothing while the package or the check is still being read", () => {
    assert.deepEqual(signReadiness(true, { status: "loading" }, IDLE), { status: "checking" });
    assert.deepEqual(signReadiness(true, NONE, IDLE), { status: "checking" });
    assert.deepEqual(signReadiness(true, NONE, { status: "checking" }), { status: "checking" });
  });

  it("lists what the court still needs when Sign is opened on an incomplete filing", () => {
    const problems = [{ field: "complainants", message: "Add a complainant" }];
    assert.deepEqual(signReadiness(true, NONE, { status: "invalid", problems }), {
      status: "missing",
      problems,
    });
  });

  it("asks to prepare a complete filing instead of freezing it on arrival", () => {
    assert.deepEqual(signReadiness(true, NONE, { status: "valid" }), { status: "unprepared" });
  });

  it("reports a check that could not run", () => {
    const error = new Error("offline");
    assert.deepEqual(signReadiness(true, NONE, { status: "failed", error }), {
      status: "check-failed",
      error,
    });
  });

  it("does not lock signing behind a check the backend does not have", () => {
    const error = new NotIntegratedError("caseFiling.validateCase");
    assert.deepEqual(signReadiness(true, NONE, { status: "failed", error }), {
      status: "unprepared",
    });
  });

  it("keeps today's behaviour when the package itself could not be read", () => {
    assert.deepEqual(signReadiness(true, { status: "failed", error: new Error("x") }, IDLE), {
      status: "ready",
    });
  });
});

describe("signStepLocked", () => {
  it("locks Sign while the filing is not complete", () => {
    assert.equal(signStepLocked(createBlankDraft("d1")), true);
  });

  it("never hides signatures already in progress", () => {
    const requested = createBlankDraft("d2");
    requested.sign.requestedAt = "2026-11-30T10:00:00.000Z";
    assert.equal(signStepLocked(requested), false);

    const signed = createBlankDraft("d3");
    signed.sign.signed = { you: { at: "2026-11-30T10:00:00.000Z", with: "aadhaar" } };
    assert.equal(signStepLocked(signed), false);
  });

  it("keeps Sign open for a filed complaint and a scrutiny correction", () => {
    const filed = createBlankDraft("d4");
    filed.status = "filed";
    assert.equal(signStepLocked(filed), false);

    const returned = createBlankDraft("d5");
    returned.scrutinyReturn = { resubmittedAt: null };
    assert.equal(signStepLocked(returned), false);
  });
});
