import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { SCRUTINY_DEFECTS } from "@/lib/tasks/scrutiny-return";
import type { DefectTarget } from "@/lib/tasks/types";
import { blankCheque, blankComplainant, blankNotice, createBlankDraft } from "./blank";
import type { FilingDraft } from "./types";
import {
  TARGETABLE_FIELDS,
  TARGETABLE_STEPS,
  decodeAddress,
  encodeAddress,
  isTargetable,
  readTarget,
  targetControlKind,
  targetDropDown,
  writeTarget,
} from "./targets";

const draft = () => createBlankDraft("d-test");

const KOLLAM = {
  line1: "1 Hill Road",
  city: "Kollam",
  district: "Kollam",
  state: "Kerala",
  pin: "691001",
};

/** A draft with enough repeating records to hold this target — "Cheque 2" needs two. */
function draftWith(target: DefectTarget): FilingDraft {
  const d = draft();
  if (target.kind !== "field") return d;
  const wanted = (target.instance ?? 0) + 1;
  while (d.cheques.length < wanted) d.cheques.push(blankCheque());
  while (d.complainants.length < wanted) d.complainants.push(blankComplainant());
  while (d.notices.length < wanted) d.notices.push(blankNotice());
  return d;
}

/**
 * The trap this guards against: a defect whose target the form cannot render. It shows no
 * frame, so it can never be resolved, so the submit gate never opens — and nothing on the
 * screen says why. Every target the type admits has to reach a real place on the draft.
 */
describe("every target the type admits is a place the form can show", () => {
  it("reads and writes every listed field on a blank draft", () => {
    for (const step of TARGETABLE_STEPS) {
      for (const field of TARGETABLE_FIELDS[step]) {
        const target: DefectTarget = {
          kind: "field",
          step,
          instance: 0,
          field,
          label: field,
          sectionLabel: step,
        };
        const d = draft();
        assert.equal(
          typeof readTarget(d, target),
          "string",
          `${step} › ${field} does not resolve on the draft`,
        );
        // An address is written as its encoded string; every other field takes plain text.
        const value = targetControlKind(target) === "address" ? encodeAddress(KOLLAM) : "corrected";
        writeTarget(d, target, value);
        assert.equal(readTarget(d, target), value, `${step} › ${field} is not writable`);
      }
    }
  });

  it("admits no step without a row mapping", () => {
    assert.ok(TARGETABLE_STEPS.length > 0);
    for (const step of TARGETABLE_STEPS) {
      assert.ok(TARGETABLE_FIELDS[step].length > 0, `${step} lists no fields`);
    }
  });

  it("the seeded scrutiny return only points at targets the form can render", () => {
    for (const defect of SCRUTINY_DEFECTS) {
      assert.ok(
        isTargetable(defect.target),
        `defect ${defect.n} points at something the form cannot show`,
      );
      if (defect.target.kind === "field") {
        assert.equal(
          typeof readTarget(draftWith(defect.target), defect.target),
          "string",
          `defect ${defect.n} does not resolve on a draft`,
        );
      }
    }
  });

  it("rejects a field the form has not wired", () => {
    assert.equal(
      isTargetable({
        kind: "field",
        step: "cheque",
        field: "notAField",
        label: "x",
        sectionLabel: "x",
      }),
      false,
    );
  });
});

describe("the control the inset offers for a corrected value", () => {
  it("matches the kind the flagged field itself uses", () => {
    const field = (step: "cheque" | "demand-notice", name: string): DefectTarget => ({
      kind: "field",
      step,
      field: name,
      label: name,
      sectionLabel: "Case details",
    });
    assert.equal(targetControlKind(field("cheque", "amount")), "amount");
    assert.equal(targetControlKind(field("cheque", "dateOnCheque")), "date");
    assert.equal(targetControlKind(field("demand-notice", "dispatchDate")), "date");
    assert.equal(targetControlKind(field("cheque", "ifsc")), "text");
  });

  it("offers the form's own drop-down for its select fields", () => {
    const target = (step: "cheque" | "demand-notice", name: string): DefectTarget => ({
      kind: "field",
      step,
      field: name,
      label: name,
      sectionLabel: "Case details",
    });
    assert.equal(targetControlKind(target("demand-notice", "modeService")), "dropdown");
    assert.equal(targetDropDown(target("demand-notice", "modeService")), "modeOfService");
    assert.equal(targetDropDown(target("cheque", "returnReason")), "returnReason");
    assert.equal(targetDropDown(target("cheque", "ifsc")), null);
  });

  it("offers yes / no for the radio fields of the jurisdiction and notice steps", () => {
    const yesNo = (step: "jurisdiction" | "demand-notice", name: string): DefectTarget => ({
      kind: "field",
      step,
      field: name,
      label: name,
      sectionLabel: "Case details",
    });
    for (const [step, name] of [
      ["jurisdiction", "deposited"],
      ["jurisdiction", "otherPending"],
      ["demand-notice", "delivered"],
      ["demand-notice", "replied"],
    ] as const) {
      assert.equal(targetControlKind(yesNo(step, name)), "yesno", name);
    }
  });

  it("a document has no value control — its inset holds the replacement instead", () => {
    assert.equal(
      targetControlKind({
        kind: "doc",
        step: "upload",
        slotKey: "n1ad",
        label: "AD card",
        sectionLabel: "Documents",
      }),
      "text",
    );
  });
});

describe("an address target", () => {
  const res: DefectTarget = {
    kind: "field",
    step: "complainant",
    instance: 0,
    field: "res",
    label: "Residential address",
    sectionLabel: "Complainant 1",
  };

  it("is edited with the address control", () => {
    assert.equal(targetControlKind(res), "address");
    assert.ok(isTargetable(res));
  });

  it("reads the complainant's residential address as one encoded string", () => {
    const d = draft();
    d.complainants[0].res = { ...KOLLAM };
    assert.equal(readTarget(d, res), encodeAddress(KOLLAM));
  });

  it("writes an address back onto the complainant, part by part", () => {
    const d = draft();
    writeTarget(d, res, encodeAddress({ ...KOLLAM, city: "Kochi" }));
    assert.deepEqual(d.complainants[0].res, { ...KOLLAM, city: "Kochi" });
  });

  it("does not trim what is typed, so a space between two words survives", () => {
    const d = draft();
    writeTarget(d, res, encodeAddress({ ...KOLLAM, line1: "Hill " }));
    assert.equal(d.complainants[0].res.line1, "Hill ");
  });

  it("is unchanged until a part of the address differs", () => {
    const d = draft();
    d.complainants[0].res = { ...KOLLAM };
    const filed = readTarget(d, res);
    writeTarget(d, res, encodeAddress(KOLLAM));
    assert.equal(readTarget(d, res), filed);
    writeTarget(d, res, encodeAddress({ ...KOLLAM, pin: "691002" }));
    assert.notEqual(readTarget(d, res), filed);
  });

  it("ignores a value that is not an encoded address", () => {
    const d = draft();
    d.complainants[0].res = { ...KOLLAM };
    writeTarget(d, res, "not an address");
    assert.deepEqual(d.complainants[0].res, KOLLAM);
    assert.equal(decodeAddress("not an address"), null);
    assert.equal(decodeAddress("[1,2]")?.line1, "");
  });
});

describe("choice targets", () => {
  const complainant = (field: string): DefectTarget => ({
    kind: "field",
    step: "complainant",
    instance: 0,
    field,
    label: field,
    sectionLabel: "Complainant 1",
  });

  it("are edited with a select (gender) and a yes/no (differently abled)", () => {
    assert.equal(targetControlKind(complainant("gender")), "gender");
    assert.equal(targetControlKind(complainant("differentlyAbled")), "yesno");
    assert.equal(targetControlKind(complainant("name")), "text");
  });

  it("read and write on the complainant", () => {
    const d = draft();
    writeTarget(d, complainant("gender"), "female");
    writeTarget(d, complainant("differentlyAbled"), "no");
    assert.equal(d.complainants[0].gender, "female");
    assert.equal(readTarget(d, complainant("differentlyAbled")), "no");
  });
});

describe("accused and witness targets", () => {
  it("point at the right row of the draft", () => {
    const d = draft();
    d.witnesses[0].fullName = "raj";
    d.accused[0].name = "rohan";
    const witness: DefectTarget = {
      kind: "field",
      step: "witnesses",
      instance: 0,
      field: "fullName",
      label: "Full name",
      sectionLabel: "Witness 1",
    };
    const accused: DefectTarget = { ...witness, step: "accused", field: "name" };
    assert.equal(readTarget(d, witness), "raj");
    assert.equal(readTarget(d, accused), "rohan");
    writeTarget(d, witness, "raj kumar");
    assert.equal(d.witnesses[0].fullName, "raj kumar");
  });
});

describe("an explain-only target", () => {
  const advocate: DefectTarget = {
    kind: "field",
    step: "advocate",
    instance: 0,
    field: "ADV-4",
    label: "Full name",
    sectionLabel: "Advocate 1",
    explainOnly: true,
  };

  it("has nothing to edit", () => {
    assert.equal(targetControlKind(advocate), "none");
    assert.ok(isTargetable(advocate));
  });

  it("always reads as the value scrutiny saw, and cannot be written", () => {
    const d = draft();
    assert.equal(readTarget(d, advocate), "");
    writeTarget(d, advocate, "changed");
    assert.equal(readTarget(d, advocate), "");
  });
});
