import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { caseFileDigitalPane } from "./case-file-digital";
import { CASES } from "./fixtures";

const record = CASES.find((item) => item.id === "c-1001");

describe("case file digital read (CFL-21)", () => {
  it("reads an application as the data it was filed with", () => {
    assert.ok(record);
    const pane = caseFileDigitalPane(record, "application-bail");
    assert.equal(pane?.title, "Bail");
    assert.ok(pane?.fields?.some((item) => item.term === "Application number"));
    assert.ok(pane?.blocks?.some((block) => block.title === "What it asks"));
  });

  it("reads an objection with the application it objects to", () => {
    assert.ok(record);
    const pane = caseFileDigitalPane(record, "objection-advancement");
    assert.ok(pane?.fields?.some((item) => item.term === "Objection to"));
  });

  it("leaves a document attached to an application without a data read", () => {
    assert.ok(record);
    assert.equal(caseFileDigitalPane(record, "bail-solvency"), undefined);
  });
});
