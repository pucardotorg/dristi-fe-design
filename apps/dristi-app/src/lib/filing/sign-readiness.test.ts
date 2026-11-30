import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createBlankDraft } from "./blank";
import { incompleteSections, nextToFix } from "./selectors";
import { previewLocked, signReadiness } from "./sign-readiness";
import type { SigningPackage } from "./types";
import type { SigningPackageState } from "./use-signing-package";

// Only presence matters here: an open package means the case was checked and prepared.
const PKG = {} as SigningPackage; // safe: never read, only compared with null

const NONE: SigningPackageState = { status: "ready", pkg: null };
const OPEN: SigningPackageState = { status: "ready", pkg: PKG };

describe("signReadiness", () => {
  it("leaves drafts that never reached the backend as they were", () => {
    assert.deepEqual(signReadiness(false, { status: "idle" }), { status: "ready" });
  });

  it("offers signing once the case has its signing copy (came through Continue to sign)", () => {
    assert.deepEqual(signReadiness(true, OPEN), { status: "ready" });
  });

  it("offers nothing while the package is still being read", () => {
    assert.deepEqual(signReadiness(true, { status: "loading" }), { status: "checking" });
  });

  it("asks to prepare a case opened from the steps menu, instead of freezing it on arrival", () => {
    assert.deepEqual(signReadiness(true, NONE), { status: "unprepared" });
  });

  it("keeps today's behaviour when the package itself could not be read", () => {
    assert.deepEqual(signReadiness(true, { status: "failed", error: new Error("x") }), {
      status: "ready",
    });
  });
});

describe("previewLocked", () => {
  it("locks Preview and Sign while the filing is not complete", () => {
    assert.equal(previewLocked(createBlankDraft("d1")), true);
  });

  it("never hides signatures already in progress", () => {
    const requested = createBlankDraft("d2");
    requested.sign.requestedAt = "2026-11-30T10:00:00.000Z";
    assert.equal(previewLocked(requested), false);

    const signed = createBlankDraft("d3");
    signed.sign.signed = { you: { at: "2026-11-30T10:00:00.000Z", with: "aadhaar" } };
    assert.equal(previewLocked(signed), false);
  });

  it("keeps them open for a filed complaint and a scrutiny correction", () => {
    const filed = createBlankDraft("d4");
    filed.status = "filed";
    assert.equal(previewLocked(filed), false);

    const returned = createBlankDraft("d5");
    returned.scrutinyReturn = { resubmittedAt: null };
    assert.equal(previewLocked(returned), false);
  });
});

describe("nextToFix", () => {
  it("goes on to the next unfinished section after this one, wrapping round", () => {
    const draft = createBlankDraft("d6");
    const left = incompleteSections(draft);
    assert.ok(left.length > 2);
    assert.equal(nextToFix(draft, null), left[0]);
    assert.equal(nextToFix(draft, left[0]), left[1]);
    assert.equal(nextToFix(draft, left[left.length - 1]), left[0]);
  });
});
