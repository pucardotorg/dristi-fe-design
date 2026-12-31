import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createBlankDraft } from "./blank";
import { filerUnrelated, incompleteSections, nextToFix } from "./selectors";
import { documentsLocked, signStepLocked } from "./sign-readiness";
import { whatsLeft } from "./whats-left";

describe("signStepLocked", () => {
  it("locks Sign while the filing is not complete", () => {
    assert.equal(signStepLocked(createBlankDraft("d1"), null), true);
  });

  it("never hides signatures already in progress", () => {
    const requested = createBlankDraft("d2");
    requested.sign.requestedAt = "2026-11-30T10:00:00.000Z";
    assert.equal(signStepLocked(requested, null), false);

    const signed = createBlankDraft("d3");
    signed.sign.signed = { you: { at: "2026-11-30T10:00:00.000Z", with: "aadhaar" } };
    assert.equal(signStepLocked(signed, null), false);
  });

  it("leaves a backend case to the backend's check, however incomplete it looks here", () => {
    const draft = createBlankDraft("d-case");
    draft.caseId = "case-1";
    assert.equal(signStepLocked(draft, null), false);
  });

  it("locks Sign on the same list Preview shows, FIL-06 included", () => {
    const advocate = {
      role: "ADVOCATE" as const,
      name: "A",
      mobile: "9876543210",
      email: "",
      barNumber: "KL/1/2020",
    };
    const draft = createBlankDraft("d-fil06-lock");
    draft.advocates[0].barNumber = "KL/9/2019";
    const left = whatsLeft(draft, advocate);
    assert.ok(left.some((s) => s.items.some((x) => x.kind === "filer")));
    assert.equal(signStepLocked(draft, advocate), left.length > 0);
  });

  it("keeps Sign open for a filed complaint and a scrutiny correction", () => {
    const filed = createBlankDraft("d4");
    filed.status = "filed";
    assert.equal(signStepLocked(filed, null), false);

    const returned = createBlankDraft("d5");
    returned.scrutinyReturn = { resubmittedAt: null };
    assert.equal(signStepLocked(returned, null), false);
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

describe("documentsLocked", () => {
  it("leaves a draft's documents open", () => {
    assert.equal(documentsLocked(createBlankDraft("d-open")), false);
  });

  it("locks them once the filing has gone out for signature", () => {
    const draft = createBlankDraft("d-sent");
    draft.sign.requestedAt = "2026-12-03T10:00:00.000Z";
    assert.equal(documentsLocked(draft), true);
  });

  it("locks them on a filed case", () => {
    const draft = createBlankDraft("d-filed");
    draft.status = "filed";
    assert.equal(documentsLocked(draft), true);
  });
});

describe("filerUnrelated (FIL-06)", () => {
  const advocate = {
    role: "ADVOCATE" as const,
    name: "A",
    mobile: "9876543210",
    email: "",
    barNumber: "KL/1/2020",
  };

  it("is false for an advocate on record", () => {
    const draft = createBlankDraft("d-fil06");
    draft.advocates[0].barNumber = "kl/1/2020";
    assert.equal(filerUnrelated(draft, advocate), false);
  });

  it("is true once the filing advocate is taken off the case", () => {
    const draft = createBlankDraft("d-fil06-gone");
    draft.advocates[0].barNumber = "KL/9/2019";
    assert.equal(filerUnrelated(draft, advocate), true);
  });

  it("does not judge a clerk, or an account it could not read", () => {
    const draft = createBlankDraft("d-fil06-clerk");
    assert.equal(filerUnrelated(draft, { ...advocate, role: "CLERK" }), false);
    assert.equal(filerUnrelated(draft, null), false);
  });

  it("finds a litigant among the complainants by mobile", () => {
    const draft = createBlankDraft("d-fil06-litigant");
    const litigant = { ...advocate, role: "LITIGANT" as const, barNumber: "" };
    draft.complainants[0].mobile = "";
    assert.equal(filerUnrelated(draft, litigant), true);
    draft.complainants[0].mobile = "9876543210";
    assert.equal(filerUnrelated(draft, litigant), false);
  });
});
