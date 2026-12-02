import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildDocumentGroups, createBlankDraft } from "./blank";
import type { UserProfile } from "./types";
import { whatsLeft } from "./whats-left";

const ADVOCATE: UserProfile = {
  role: "ADVOCATE",
  name: "A",
  mobile: "9876543210",
  email: "",
  barNumber: "KL/1/2020",
};

describe("whatsLeft", () => {
  it("lists unfinished sections in the filing's order, documents by name", () => {
    const draft = createBlankDraft("left-1");
    draft.complainants[0].pip = "no";
    draft.documents = buildDocumentGroups(draft);
    const left = whatsLeft(draft, null);
    const steps = left.map((s) => s.step);
    assert.equal(steps[0], "complainant");
    assert.ok(steps.indexOf("cheque") < steps.indexOf("documents"));
    const docs = left.find((s) => s.step === "documents")?.items[0];
    assert.equal(docs?.kind, "documents");
    if (docs?.kind === "documents") {
      assert.equal(docs.done, 0);
      assert.ok(docs.missing.includes("Cheque"));
    }
  });

  it("names the filer who is no longer on the case (FIL-06) under Advocate", () => {
    const draft = createBlankDraft("left-2");
    draft.advocates[0].barNumber = "KL/9/2019";
    const advocate = whatsLeft(draft, ADVOCATE).find((s) => s.step === "advocate");
    assert.equal(advocate?.items[0].kind, "filer");
  });
});
