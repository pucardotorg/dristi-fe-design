import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { flattenLeaves, type CaseFileNode } from "./case-file";
import {
  caseFileBaseId,
  caseFileTree,
  exhibitSeries,
  isMarkableCaseFileDoc,
  nextExhibitNumbers,
  openingExhibits,
  stateExhibits,
} from "./case-file-format";
import { SandboxCasesRepository } from "./data/sandbox";
import type { CaseFileDocument } from "./types";

const label = (key: string, values?: Record<string, string>) =>
  key.replace("casesCaseFile_", "") + (values?.witness ? ` ${values.witness}` : "");
const none = () => undefined;

const DOCS: CaseFileDocument[] = [
  { id: "complaint", category: "complaint", name: "Complaint", href: "/c.pdf" },
  { id: "cheque", category: "original-filing", name: "Cheque", href: "/f.pdf", page: 2 },
  { id: "bond", category: "bail-bonds", name: "Bail bond - A", href: "/b.pdf" },
  {
    id: "surety",
    category: "bail-bonds",
    name: "Document attached: Surety bond",
    href: "/b.pdf",
    submittedWith: "bond",
  },
  {
    id: "order-1",
    category: "orders",
    name: "Order: One - 1 July 2025",
    href: "/o.pdf",
    linkedTo: ["complaint", "bond"],
  },
  { id: "order-2", category: "orders", name: "Order: Two - 2 July 2025", href: "/o.pdf" },
  { id: "roznama-1", category: "roznamas", name: "Roznama - 1 July 2025", href: "/r.pdf" },
  { id: "app", category: "applications", name: "Bail - CMP/1/2025", href: "/a.pdf" },
  {
    id: "app-doc",
    category: "applications",
    name: "Document attached: Proof of solvency",
    href: "/a.pdf",
    submittedWith: "app",
  },
  {
    id: "objection",
    category: "applications",
    name: "Objection - CMP/1/2025",
    href: "/a.pdf",
    objectsTo: "app",
  },
  { id: "summons", category: "processes", name: "Summons via RPAD - 1 July 2025", href: "/p.pdf" },
  {
    id: "report",
    category: "processes",
    name: "Execution report - 9 July 2025",
    href: "/p.pdf",
    reportOn: "summons",
  },
  {
    id: "order-3",
    category: "orders",
    name: "Order: Three - 3 July 2025",
    href: "/o.pdf",
    linkedTo: ["app", "summons"],
  },
];

function byNumber(nodes: CaseFileNode[], number: string): CaseFileNode | undefined {
  for (const node of nodes) {
    if (node.number === number) return node;
    const found = node.children ? byNumber(node.children, number) : undefined;
    if (found) return found;
  }
  return undefined;
}

describe("case file format (case-file.md §2, §6.1, §6.2)", () => {
  it("lays Gujarat out in v42's order, with All documents and no Original filing or Other documents (§6.1)", () => {
    const gujarat = caseFileTree("gujarat", DOCS, none, label);
    assert.deepEqual(
      gujarat.map((node) => node.id),
      [
        "synopsis",
        "roznama",
        "exhibits",
        "orders",
        "all-documents",
        "complaint",
        "affidavits",
        "applications",
        "judgment",
        "recorded-statements",
        "processes",
        "bail-bonds",
        "vakalatnamas",
        "payment-receipts",
        "roznamas",
      ],
    );
    assert.equal(gujarat[1].label, "roznama");
    assert.equal(gujarat[14].label, "roznamas");
  });

  it("leaves both Roznama sections and All documents out of Kerala", () => {
    const kerala = caseFileTree("kerala", DOCS, none, label);
    assert.equal(kerala.length, 14);
    for (const id of ["roznama", "roznamas", "all-documents"]) {
      assert.ok(!kerala.some((node) => node.id === id), id);
    }
  });

  it("puts Orders second in Punjab & Haryana, after Synopsis", () => {
    const pnh = caseFileTree("punjab-haryana", DOCS, none, label);
    assert.equal(pnh.length, 14);
    assert.deepEqual(
      pnh.slice(0, 3).map((node) => node.id),
      ["synopsis", "orders", "complaint"],
    );
  });

  it("numbers a single-document section as the section, with its linked orders below", () => {
    const complaint = byNumber(caseFileTree("kerala", DOCS, none, label), "2");
    assert.equal(complaint?.id, "complaint");
    assert.deepEqual(
      complaint?.children?.map((node) => [node.number, node.id]),
      [["2.1", "order-1@complaint"]],
    );
  });

  it("shows what was submitted with a bail bond before the orders on it (CFL-03)", () => {
    const tree = caseFileTree("kerala", DOCS, none, label);
    const bond = tree.find((node) => node.id === "bail-bonds")?.children?.[0];
    assert.deepEqual(
      bond?.children?.map((node) => node.id),
      ["surety@bond", "order-1@bond"],
    );
    assert.equal(tree.find((node) => node.id === "bail-bonds")?.children?.length, 1);
  });

  it("shows an application's documents, then its objection, then its orders (CFL-03, CFL-05)", () => {
    const tree = caseFileTree("kerala", DOCS, none, label);
    const applications = tree.find((node) => node.id === "applications")?.children;
    assert.deepEqual(
      applications?.map((node) => node.id),
      ["app"],
      "the objection and the attachment are not in the section's own list",
    );
    assert.deepEqual(
      applications?.[0].children?.map((node) => node.id),
      ["app-doc@app", "objection@app", "order-3@app"],
    );
  });

  it("shows a process's execution reports before its orders", () => {
    const tree = caseFileTree("kerala", DOCS, none, label);
    const processes = tree.find((node) => node.id === "processes")?.children;
    assert.deepEqual(
      processes?.map((node) => [node.id, node.children?.map((child) => child.id)]),
      [["summons", ["report@summons", "order-3@summons"]]],
    );
  });

  it("splits Orders into linked and independent (CFL-06)", () => {
    const orders = caseFileTree("kerala", DOCS, none, label).find((node) => node.id === "orders");
    assert.deepEqual(
      orders?.children?.map((part) => part.children?.map((node) => node.id)),
      [["order-1", "order-3"], ["order-2"]],
    );
  });

  it("shows a marked document's number in the state's sequence and copies it to Exhibits (CFL-07, CFL-09, CFL-31)", () => {
    /* Stored as given, in the state's format; the sample's own exhibits take the
       first numbers of each sequence. */
    const markedAs = (number: string) => (id: string) => (id === "cheque" ? number : undefined);
    const gujarat = caseFileTree("gujarat", DOCS, markedAs("E12"), label);
    assert.equal(byNumber(gujarat, "5.2")?.label, "Cheque (E12)", "in All documents");
    /* CFL-07: Gujarat has one sequence, so no sub-section. */
    const exhibits = gujarat.find((node) => node.id === "exhibits")?.children;
    assert.deepEqual(
      exhibits?.map((node) => [node.number, node.id]),
      [["3.1", "cheque@exhibits"]],
    );
    const kerala = caseFileTree("kerala", DOCS, markedAs("Ext.P7"), label);
    assert.deepEqual(
      kerala
        .find((node) => node.id === "exhibits")
        ?.children?.map((part) => [part.label, part.children?.map((node) => node.label)]),
      [["exhibitsOfTheComplainant", ["Cheque (Ext.P7)"]]],
      "only sequences used on the case get a sub-section",
    );
    const pnh = caseFileTree("punjab-haryana", DOCS, markedAs("CW1/6"), label);
    assert.deepEqual(
      pnh
        .find((node) => node.id === "exhibits")
        ?.children?.map((part) => [part.label, part.children?.map((node) => node.label)]),
      [["exhibitsThroughWitness CW1", ["Cheque (CW1/6)"]]],
    );
  });

  it("lets only the categories in §1.2 be marked, copies included", () => {
    assert.equal(isMarkableCaseFileDoc(DOCS, "cheque"), true);
    assert.equal(isMarkableCaseFileDoc(DOCS, "cheque@exhibits"), true);
    assert.equal(isMarkableCaseFileDoc(DOCS, "order-1@complaint"), false);
    assert.equal(isMarkableCaseFileDoc(DOCS, "bond"), false);
    assert.equal(isMarkableCaseFileDoc(DOCS, "app"), false, "the application itself");
    assert.equal(isMarkableCaseFileDoc(DOCS, "app-doc"), true, "a document submitted with it");
    assert.equal(isMarkableCaseFileDoc(DOCS, "objection"), false);
    assert.equal(caseFileBaseId("order-1@surety@bond"), "order-1");
  });
});

describe("case file sandbox data", () => {
  it("links orders and attachments only to documents that exist", async () => {
    const documents = await new SandboxCasesRepository().getCaseFile("c-1001");
    const ids = new Set(documents.map((doc) => doc.id));
    assert.equal(ids.size, documents.length, "ids are unique");
    for (const doc of documents) {
      for (const target of doc.linkedTo ?? []) assert.ok(ids.has(target), target);
      if (doc.submittedWith) assert.ok(ids.has(doc.submittedWith), doc.submittedWith);
      if (doc.objectsTo) assert.ok(ids.has(doc.objectsTo), doc.objectsTo);
      if (doc.reportOn) assert.ok(ids.has(doc.reportOn), doc.reportOn);
      if (doc.linkedTo) assert.equal(doc.category, "orders", doc.id);
    }
  });

  it("gives every document in the tree a PDF", async () => {
    const documents = await new SandboxCasesRepository().getCaseFile("c-1001");
    const leaves = flattenLeaves(caseFileTree("gujarat", documents, none, label));
    assert.ok(leaves.length > documents.length, "copies are shown in more than one place");
    for (const leaf of leaves) assert.ok(leaf.href, leaf.id);
  });

  it("has an exhibit in every sequence each state uses (CFL-07)", async () => {
    const documents = await new SandboxCasesRepository().getCaseFile("c-1001");
    const subSections = (court: "kerala" | "gujarat" | "punjab-haryana") =>
      caseFileTree(court, documents, none, label)
        .find((node) => node.id === "exhibits")
        ?.children?.map((part) => [part.label, part.children?.length]);
    assert.deepEqual(subSections("kerala"), [
      ["exhibitsOfTheComplainant", 6],
      ["exhibitsOfTheAccused", 3],
      ["courtExhibits", 1],
      ["materialObjects", 1],
    ]);
    /* Gujarat has one sequence: its exhibits sit directly under Exhibits (CFL-07). */
    const gujaratExhibits = caseFileTree("gujarat", documents, none, label).find(
      (node) => node.id === "exhibits",
    )?.children;
    assert.equal(gujaratExhibits?.length, 11);
    assert.deepEqual(
      gujaratExhibits?.slice(0, 2).map((node) => [node.number, node.label]),
      [
        ["3.1", "Cheque (E1)"],
        ["3.2", "Cheque return memo (E2)"],
      ],
    );
    assert.deepEqual(subSections("punjab-haryana"), [
      ["exhibitsThroughWitness CW1", 5],
      ["exhibitsThroughWitness CW2", 1],
      ["exhibitsThroughWitness DW1", 3],
    ]);
  });

  it("numbers Gujarat's Consolidated Roznama as its section, one document", async () => {
    const documents = await new SandboxCasesRepository().getCaseFile("c-1001");
    const roznama = caseFileTree("gujarat", documents, none, label)[1];
    assert.deepEqual(
      [roznama.id, roznama.number, roznama.children],
      ["roznama-table", "2", undefined],
    );
    assert.equal(roznama.href, "/case-file/24-roznama-table.pdf");
  });

  it("lists Gujarat's All documents in the order they came in, complaint first (§1, row 18)", async () => {
    const documents = await new SandboxCasesRepository().getCaseFile("c-1001");
    const all = caseFileTree("gujarat", documents, none, label).find(
      (node) => node.id === "all-documents",
    );
    const ids = all?.children?.map((node) => caseFileBaseId(node.id)) ?? [];
    assert.deepEqual(ids.slice(0, 5), [
      "complaint",
      "dishonoured-cheque",
      "cheque-return-memo",
      "legal-demand-notice",
      "proof-of-dispatch",
    ]);
    const categories = new Set(ids.map((id) => documents.find((doc) => doc.id === id)?.category));
    assert.deepEqual([...categories].sort(), [
      "affidavits",
      "applications",
      "bail-bonds",
      "complaint",
      "original-filing",
      "other-documents",
      "recorded-statements",
      "vakalatnamas",
    ]);
    const filed = ids.map((id) => {
      const doc = documents.find((item) => item.id === id);
      return Date.parse(doc?.filed ?? doc?.name.split(" - ").pop() ?? "");
    });
    assert.ok(
      filed.every((day, index) => index === 0 || filed[index - 1] <= day),
      "in date order",
    );
    assert.ok(!ids.includes("bail-surety-id"), "an attachment sits under its application");
    const bail = all?.children?.find((node) => node.id === "application-bail@all-documents");
    assert.deepEqual(
      bail?.children?.map((node) => caseFileBaseId(node.id)),
      ["bail-surety-id", "bail-solvency", "order-appearance-plea-bail"],
      "under an application: its attachments, then its orders",
    );
    const advancement = all?.children?.find(
      (node) => node.id === "application-advancement@all-documents",
    );
    assert.deepEqual(
      advancement?.children?.map((node) => caseFileBaseId(node.id)),
      ["advancement-bank-letter", "objection-advancement", "order-day-evidence-complainant"],
      "an application's objection after its attachments",
    );
  });

  it("knows the sample case's own exhibit numbers, so they are not marked again", () => {
    const exhibitFor = stateExhibits("kerala", none);
    assert.equal(exhibitFor("legal-demand-notice"), "Ext.P3");
    assert.equal(exhibitFor("cheque"), undefined);
  });

  it("shows a number marked in this visit as it was given, in the state's format", () => {
    const exhibitFor = stateExhibits("kerala", (id) => (id === "memo" ? "Ext.P7" : undefined));
    assert.equal(exhibitFor("memo"), "Ext.P7");
  });

  it("offers each state's series, a witness-based one once per numbered witness (EVM-09, EVM-10)", () => {
    const witnesses = ["CW1", "DW1"];
    assert.deepEqual(
      exhibitSeries("kerala", []).map((series) => series.id),
      ["Ext.P", "Ext.D", "Ext.C", "M.O."],
    );
    assert.deepEqual(
      exhibitSeries("gujarat", []).map((series) => series.id),
      ["E"],
    );
    assert.deepEqual(
      exhibitSeries("punjab-haryana", witnesses).map((series) => series.id),
      ["E", "CW1", "DW1"],
    );
  });

  it("numbers the next documents after the highest in their series, never reusing one (EVM-11)", () => {
    const [complainant, , , objects] = exhibitSeries("kerala", []);
    const taken = [...Object.values(openingExhibits("kerala")), "Ext.P7"];
    assert.deepEqual(nextExhibitNumbers(taken, complainant, 2), ["Ext.P8", "Ext.P9"]);
    assert.deepEqual(nextExhibitNumbers(taken, objects, 1), ["M.O.2"]);
    assert.deepEqual(
      nextExhibitNumbers(
        Object.values(openingExhibits("gujarat")),
        exhibitSeries("gujarat", [])[0],
        1,
      ),
      ["E12"],
    );
    const throughCw1 = exhibitSeries("punjab-haryana", ["CW1"])[1];
    assert.deepEqual(
      nextExhibitNumbers(Object.values(openingExhibits("punjab-haryana")), throughCw1, 1),
      ["CW1/6"],
    );
  });
});
