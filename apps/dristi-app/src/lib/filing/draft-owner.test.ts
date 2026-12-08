import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { listsDraft, listsFor } from "./data/indexeddb";

describe("which drafts an account lists in a shared browser", () => {
  it("lists a draft for the account that saved it, however the number is written", () => {
    assert.equal(listsFor("+919876543210", "9876543210"), true);
  });

  it("hides a draft another account saved", () => {
    assert.equal(listsFor("+919876543210", "+919000000000"), false);
  });

  it("hides every claimed draft when no one is signed in", () => {
    assert.equal(listsFor("+919876543210", null), false);
  });

  it("lists a draft no account has claimed (older saves, samples) for everyone", () => {
    assert.equal(listsFor(undefined, "+919000000000"), true);
    assert.equal(listsFor(undefined, null), true);
  });
});

describe("demo filings outside the sandbox", () => {
  const sample = { id: "sample-draft-3" };
  const returned = { id: "draft-scrutiny-sainaba" };
  const real = { id: "729fdfed-54cf-4f6f-9fc9-733a5270413e" };

  it("leaves the seeded samples and scrutiny returns out against the backend", () => {
    assert.equal(listsDraft(sample, "+919000000000", false), false);
    assert.equal(listsDraft(returned, "+919000000000", false), false);
  });

  it("still lists them in the sandbox", () => {
    assert.equal(listsDraft(sample, "+919000000000", true), true);
    assert.equal(listsDraft(returned, null, true), true);
  });

  it("lists a real draft in either mode, by its owner", () => {
    assert.equal(listsDraft(real, "+919000000000", false), true);
    assert.equal(listsDraft({ ...real, owner: "+919876543210" }, "+919000000000", false), false);
  });
});
