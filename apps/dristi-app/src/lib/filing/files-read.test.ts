import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { readCaseThenHere } from "./files";

const blob = (text: string) => new Blob([text]);
const none = async () => null;
const fails = async (): Promise<Blob | null> => {
  throw new Error("503");
};

describe("reading a document: the case first, then this browser", () => {
  it("takes the case's copy when it has one", async () => {
    const got = await readCaseThenHere(
      async () => blob("case"),
      async () => blob("here"),
    );
    assert.equal(await got?.text(), "case");
  });

  it("is missing only when neither has the file", async () => {
    assert.equal(await readCaseThenHere(none, none), null);
    const got = await readCaseThenHere(none, async () => blob("here"));
    assert.equal(await got?.text(), "here");
  });

  it("falls back to this browser's copy when the case can't be reached", async () => {
    const got = await readCaseThenHere(fails, async () => blob("here"));
    assert.equal(await got?.text(), "here");
  });

  it("fails, rather than reading as missing, when the case can't be reached and there is no copy here", async () => {
    await assert.rejects(readCaseThenHere(fails, none));
  });

  it("reads this browser alone for a file not on the case", async () => {
    const got = await readCaseThenHere(null, async () => blob("here"));
    assert.equal(await got?.text(), "here");
  });
});
