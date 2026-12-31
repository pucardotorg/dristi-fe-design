import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createBlankDraft } from "./blank";
import { caseFilingLabel, caseTypeNames } from "./options";
import { draftBreadcrumbLabel } from "./selectors";

describe("case type of a new draft", () => {
  it("is Section 138 unless asked otherwise", () => {
    assert.equal(createBlankDraft("d1").caseType, "s138");
  });

  it("is the PSS Act when the PSS start row creates it", () => {
    assert.equal(createBlankDraft("d1", null, "pss25").caseType, "pss25");
  });
});

describe("caseTypeNames", () => {
  it("names a PSS Act draft by the brief's short title (PSS-02)", () => {
    const names = caseTypeNames("pss25");
    assert.equal(names.short, "S-25, PSS Act");
    assert.equal(names.label, "S-25, PSS Act");
  });

  it("names a Section 138 draft as before", () => {
    assert.equal(caseTypeNames("s138").short, "S-138, NI Act");
  });
});

describe("the breadcrumb's name for a draft", () => {
  it("says which complaint a fresh draft is", () => {
    assert.equal(caseFilingLabel("pss25"), "Case filing under S-25, PSS Act");
    assert.equal(
      draftBreadcrumbLabel(createBlankDraft("d1", null, "pss25")),
      "Case filing under S-25, PSS Act",
    );
    assert.equal(draftBreadcrumbLabel(createBlankDraft("d1")), "Case filing under S-138, NI Act");
  });

  it("switches to the parties once they are typed", () => {
    const draft = createBlankDraft("d1", null, "pss25");
    draft.complainants[0].name = "Asha Finance";
    draft.accused[0].name = "Ravi Patel";
    assert.equal(draftBreadcrumbLabel(draft), "Asha Finance vs Ravi Patel");
  });
});
