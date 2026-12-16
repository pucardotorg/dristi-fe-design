import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { canMarkDocument, documentsFile, documentTypeShown, withProvisionalIds } from "./documents";
import { SandboxCasesRepository } from "./data/sandbox";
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

describe("A document's number is the id it was stored under (DOC-15)", () => {
  it("is the stored id once on the record, and none while a draft or a bail bond", () => {
    const record = findCaseRecord("c-1001");
    assert.ok(record);
    const [stored] = documentsFile(record).documents.filter(
      (document) => document.submissionStatus === "submitted" && document.type !== "bail-bond",
    );
    assert.ok(stored);
    const draft = { ...stored, id: "draft", submissionStatus: "draft" as const };
    const bond = { ...stored, id: "bond", type: "bail-bond" as const };
    const [numbered, unnumbered, bondRow] = withProvisionalIds([stored, draft, bond]);
    assert.equal(numbered.provisionalId, stored.filingId);
    assert.doesNotMatch(numbered.provisionalId ?? "", /^DOC-/);
    assert.equal(unnumbered.provisionalId, null);
    assert.equal(bondRow.provisionalId, null);
  });
});

describe("A document's title is its name in the case file (DOC-10)", () => {
  it("the featured case's filing papers, vakalatnama and bail bond read as the case file names them", async () => {
    const record = findCaseRecord("c-1001");
    assert.ok(record);
    const names = new Set(
      (await new SandboxCasesRepository().getCaseFile(record.id)).map((doc) => doc.name),
    );
    const titles = documentsFile(record).documents.map((document) => document.title);
    for (const title of [
      "Cheque",
      "Cheque return memo",
      "Legal demand notice",
      "Proof of dispatch of demand notice",
      "Vakalatnama - Sunil Varghese",
      "Bail bond - Anand Traders",
    ]) {
      assert.ok(titles.includes(title), `Documents lists ${title}`);
      assert.ok(names.has(title), `the case file names ${title}`);
    }
  });

  it("a vakalatnama is named after the litigant its advocate stands for", () => {
    const record = findCaseRecord("c-1002");
    assert.ok(record);
    const titles = documentsFile(record)
      .documents.filter((document) => document.type === "vakalatnama")
      .map((document) => document.title);
    assert.deepEqual(titles, [
      `Vakalatnama - ${record.parties.complainant}`,
      `Vakalatnama - ${record.parties.accused}`,
    ]);
  });
});

describe("A document's type is what it is (DOC-12)", () => {
  it("fixed for vakalatnamas, bail bonds and recorded statements", () => {
    assert.equal(
      documentTypeShown({ type: "vakalatnama", source: "filing", title: "Vakalatnama - A" }),
      "Vakalatnama",
    );
    assert.equal(
      documentTypeShown({ type: "bail-bond", source: "bail-bond", title: "Bail bond - A" }),
      "Bail bond",
    );
    assert.equal(
      documentTypeShown({
        type: "deposition",
        source: "recording-statements",
        title: "Deposition of PW-1",
      }),
      "Recorded statement",
    );
  });

  it("the type the filer chose when submitted directly", () => {
    assert.equal(
      documentTypeShown({
        type: "affidavit",
        source: "submission",
        title: "Chief affidavit of PW-2",
      }),
      "Affidavit",
    );
  });

  it("the upload slot or field, which is its title, when filed with the complaint or an application", () => {
    assert.equal(
      documentTypeShown({ type: "filing", source: "filing", title: "Cheque" }),
      "Cheque",
    );
    assert.equal(
      documentTypeShown({ type: "application", source: "application", title: "Proof of solvency" }),
      "Proof of solvency",
    );
  });
});
