import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { canMarkDocument, documentsFile } from "./documents";
import { findCaseRecord } from "./party-cases";

describe("Which documents can be marked as evidence (case-file.md §1.2)", () => {
  it("a vakalatnama and a bail bond cannot; filing documents and depositions can", () => {
    assert.equal(canMarkDocument({ type: "vakalatnama" }), false);
    assert.equal(canMarkDocument({ type: "bail-bond" }), false);
    assert.equal(canMarkDocument({ type: "filing" }), true);
    assert.equal(canMarkDocument({ type: "affidavit" }), true);
    assert.equal(canMarkDocument({ type: "deposition" }), true);
    assert.equal(canMarkDocument({ type: "application" }), true);
  });

  it("the featured case's vakalatnama is typed Vakalatnama, so it offers no Mark", () => {
    const record = findCaseRecord("c-1001");
    assert.ok(record);
    const vakalatnamas = documentsFile(record).documents.filter((document) =>
      document.title.startsWith("Vakalatnama"),
    );
    assert.ok(vakalatnamas.length > 0);
    for (const document of vakalatnamas) {
      assert.equal(document.type, "vakalatnama", document.title);
      assert.equal(canMarkDocument(document), false, document.title);
    }
  });
});
