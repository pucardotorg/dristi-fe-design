import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  alreadyOpened,
  openedStep,
  parseProgress,
  progressKey,
  progressOf,
  sectionOpened,
  withDismissed,
  type DraftProgress,
} from "./draft-progress";

const ON_CHEQUE: DraftProgress = {
  lastStep: "cheque",
  visited: ["upload", "complainant", "cheque"],
  dismissed: { advocateInfo: true, accusedAddress: false },
};

describe("draft progress lives apart from the draft", () => {
  it("prefers the saved progress over what the draft itself carries", () => {
    const progress = progressOf(ON_CHEQUE, {
      lastStep: "accused",
      dismissed: { advocateInfo: false, accusedAddress: true },
    });
    assert.equal(progress.lastStep, "accused");
    assert.deepEqual(progress.dismissed, { advocateInfo: false, accusedAddress: true });
    assert.deepEqual(progress.visited, ON_CHEQUE.visited);
  });

  it("starts a draft with no saved progress from its own fields (a sample, a bulk case)", () => {
    assert.deepEqual(progressOf(ON_CHEQUE, null), ON_CHEQUE);
  });

  it("opens a draft with no progress anywhere on the first step, nothing dismissed", () => {
    const progress = progressOf({}, null);
    // The intake screen is retired: a new draft opens on Complainant.
    assert.equal(progress.lastStep, "complainant");
    assert.equal(progress.visited, undefined);
    assert.deepEqual(progress.dismissed, { advocateInfo: false, accusedAddress: false });
  });

  it("ignores progress it cannot read, and steps it does not know", () => {
    assert.equal(parseProgress(null), null);
    assert.equal(parseProgress("not json"), null);
    assert.equal(parseProgress(JSON.stringify({ lastStep: "nowhere" })), null);
    assert.deepEqual(
      parseProgress(JSON.stringify({ lastStep: "pay-fees", visited: ["cheque", "nowhere"] })),
      {
        lastStep: "pay-fees",
        visited: ["cheque"],
        dismissed: { advocateInfo: false, accusedAddress: false },
      },
    );
  });

  it("reads back what it writes", () => {
    assert.deepEqual(parseProgress(JSON.stringify(ON_CHEQUE)), ON_CHEQUE);
  });

  it("keeps one key per draft", () => {
    assert.notEqual(progressKey("a"), progressKey("b"));
  });
});

describe("opening steps and dismissing notices", () => {
  it("records the step to resume at and that it was opened", () => {
    const next = openedStep(ON_CHEQUE, "accused");
    assert.equal(next.lastStep, "accused");
    assert.deepEqual(next.visited, ["upload", "complainant", "cheque", "accused"]);
    assert.equal(alreadyOpened(next, "accused"), true);
    assert.equal(alreadyOpened(ON_CHEQUE, "accused"), false);
  });

  it("does not list a step twice", () => {
    assert.deepEqual(openedStep(ON_CHEQUE, "complainant").visited, ON_CHEQUE.visited);
  });

  it("starts the record of a draft from before steps were tracked from what it walked", () => {
    const legacy = progressOf({ lastStep: "advocate" }, null);
    assert.equal(sectionOpened(legacy, "complainant"), true);
    assert.equal(sectionOpened(legacy, "cheque"), false);
    assert.deepEqual(openedStep(legacy, "cheque").visited, ["complainant", "advocate", "cheque"]);
  });

  it("dismisses one notice and leaves the rest", () => {
    const next = withDismissed(ON_CHEQUE, "accusedAddress");
    assert.deepEqual(next.dismissed, { advocateInfo: true, accusedAddress: true });
    assert.equal(next.lastStep, "cheque");
  });
});
