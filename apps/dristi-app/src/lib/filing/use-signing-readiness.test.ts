import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { NotIntegratedError } from "@/lib/data/source";

import type { SigningCases } from "./case-esign";
import { checkSigningReadiness, signingAllowed } from "./use-signing-readiness";
import type { ValidationResult } from "./validation";

/** A case API whose only answer is the completeness check. */
function casesValidating(answer: ValidationResult | Error): SigningCases {
  const unused = async (): Promise<never> => {
    throw new Error("Sign's check never locks or prepares anything");
  };
  return {
    async validateCase() {
      if (answer instanceof Error) throw answer;
      return answer;
    },
    getSigningPackage: unused,
    submitForSigning: unused,
    prepareSigningPackage: unused,
  };
}

describe("checkSigningReadiness", () => {
  it("lets a complete filing be signed", async () => {
    const state = await checkSigningReadiness(
      "case-1",
      casesValidating({ isValid: true, errors: [] }),
    );
    assert.deepEqual(state, { status: "ready" });
    assert.equal(signingAllowed(state), true);
  });

  it("holds signing back while the court still needs something", async () => {
    const problems = [
      { field: "documents.IDENTITY_PROOF", message: "POA holder #1 has no identity proof." },
    ];
    const state = await checkSigningReadiness(
      "case-1",
      casesValidating({ isValid: false, errors: problems }),
    );
    assert.deepEqual(state, { status: "incomplete", problems });
    assert.equal(signingAllowed(state), false);
  });

  it("holds signing back when the check fails", async () => {
    const original = console.warn;
    console.warn = () => undefined;
    try {
      const state = await checkSigningReadiness("case-1", casesValidating(new Error("offline")));
      assert.deepEqual(state, { status: "failed" });
      assert.equal(signingAllowed(state), false);
    } finally {
      console.warn = original;
    }
  });

  it("says a check not connected to the backend as itself, and does not block", async () => {
    const original = console.warn;
    console.warn = () => undefined;
    try {
      const state = await checkSigningReadiness(
        "case-1",
        casesValidating(new NotIntegratedError("cases.validateCase")),
      );
      assert.deepEqual(state, { status: "not-connected" });
      assert.equal(signingAllowed(state), true);
    } finally {
      console.warn = original;
    }
  });

  it("asks nothing, and blocks nothing, without a case", () => {
    assert.equal(signingAllowed({ status: "idle" }), true);
    assert.equal(signingAllowed({ status: "checking" }), false);
  });
});
