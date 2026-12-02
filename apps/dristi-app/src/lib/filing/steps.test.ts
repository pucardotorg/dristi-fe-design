import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getStep, neighbours, stepHref, WALK_ORDER } from "./steps";

/* The intake screen before the form is gone (owner, 2026-12-03). */
describe("steps without the intake screen", () => {
  it("starts the walk on Complainant", () => {
    assert.equal(WALK_ORDER[0], "complainant");
    assert.equal(WALK_ORDER.includes("upload"), false);
    assert.equal(neighbours("complainant").prev, null);
  });

  it("sends the old intake id to the Documents step", () => {
    assert.equal(getStep("upload").id, "documents");
    assert.equal(stepHref("d1", "upload"), "/filings/d1/documents");
  });
});
