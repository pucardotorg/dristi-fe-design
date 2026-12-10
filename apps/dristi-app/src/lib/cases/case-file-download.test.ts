import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  caseFileBundleTree,
  caseFileSectionChoices,
  choiceIds,
  keepPicked,
  linkedKindOf,
} from "./case-file-download";
import { caseFileTree } from "./case-file-format";
import type { CaseFileDocument } from "./types";

const label = (key: string) => key.replace("casesCaseFile_", "");
const none = () => undefined;

const DOCS: CaseFileDocument[] = [
  { id: "complaint", category: "complaint", name: "Complaint", href: "/c.pdf" },
  { id: "cheque", category: "original-filing", name: "Cheque", href: "/f.pdf", page: 2 },
  { id: "app", category: "applications", name: "Bail", href: "/a.pdf" },
  {
    id: "app-doc",
    category: "applications",
    name: "Document attached: Proof of solvency",
    href: "/a.pdf",
    submittedWith: "app",
  },
  {
    id: "order-1",
    category: "orders",
    name: "Order: One",
    href: "/o.pdf",
    linkedTo: ["complaint", "app"],
  },
  { id: "order-2", category: "orders", name: "Order: Two", href: "/o.pdf" },
];

const tree = caseFileTree("kerala", DOCS, none, label);
const ids = (nodes: { id: string; children?: { id: string }[] }[]) =>
  nodes.map((node) => [node.id, node.children?.map((child) => child.id)]);

describe("case file download", () => {
  it("offers every section on screen, with its sub-sections", () => {
    const choices = caseFileSectionChoices(tree);
    assert.deepEqual(
      choices.map((choice) => choice.id),
      tree.map((node) => node.id),
    );
    const orders = choices.find((choice) => choice.id === "orders");
    assert.deepEqual(
      orders?.parts.map((part) => part.id),
      ["orders-linked", "orders-independent"],
    );
    assert.deepEqual(orders && choiceIds(orders), ["orders-linked", "orders-independent"]);
  });

  it("keeps the whole tree in screen order and numbers when everything is kept", () => {
    const bundle = caseFileBundleTree(tree, () => true);
    const applications = bundle.find((node) => node.id === "applications");
    assert.deepEqual(
      applications?.children?.map((node) => [node.id, node.number]),
      [
        ["app", "5.1"],
        ["app-doc@app", "5.1.1"],
        ["order-1@app", "5.1.2"],
      ],
    );
    const complaint = bundle.find((node) => node.id === "complaint-section");
    assert.deepEqual(
      complaint?.children?.map((node) => node.id),
      ["complaint", "order-1@complaint"],
      "a one-document section keeps the orders linked to it",
    );
  });

  it("knows each kind of linked document", () => {
    assert.equal(linkedKindOf(DOCS, "app-doc@app"), "attachments");
    assert.equal(linkedKindOf(DOCS, "order-1@app"), "orders");
    assert.equal(linkedKindOf(DOCS, "cheque"), null);
  });

  it("keeps only the picked sections, without the kinds left out", () => {
    const keep = keepPicked(
      new Set(["applications", "orders-independent"]),
      new Set(["orders"]),
      DOCS,
    );
    assert.deepEqual(ids(caseFileBundleTree(tree, keep)), [
      ["applications", ["app", "app-doc@app"]],
      ["orders", ["order-2"]],
    ]);
  });

  it("keeps only the documents ticked in the index", () => {
    const ticked = new Set(["cheque", "order-2"]);
    assert.deepEqual(ids(caseFileBundleTree(tree, ({ leaf }) => ticked.has(leaf.id))), [
      ["original-filing", ["cheque"]],
      ["orders", ["order-2"]],
    ]);
  });
});
