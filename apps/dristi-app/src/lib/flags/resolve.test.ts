import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { FLAGS } from "./flags";
import { FLAGS_OFF, isOn, resolveFlags, shownBy } from "./resolve";

describe("isOn", () => {
  it("reads true in any case, as .env.example and the release notes write it", () => {
    assert.equal(isOn("true"), true);
    assert.equal(isOn("True"), true);
    assert.equal(isOn("TRUE"), true);
    assert.equal(isOn(" true "), true);
  });

  it("reads anything else as off", () => {
    assert.equal(isOn(undefined), false);
    assert.equal(isOn(""), false);
    assert.equal(isOn("false"), false);
    assert.equal(isOn("False"), false);
    assert.equal(isOn("1"), false);
    assert.equal(isOn("yes"), false);
  });
});

describe("resolveFlags", () => {
  it("turns every alpha-release flag on when FF_ALPHA_RELEASE is true", () => {
    const flags = resolveFlags({ FF_ALPHA_RELEASE: "true" });
    assert.equal(flags.FF_BULK_EFILING, true);
  });

  it("turns them off when FF_ALPHA_RELEASE is false or unset", () => {
    assert.equal(resolveFlags({ FF_ALPHA_RELEASE: "false" }).FF_BULK_EFILING, false);
    assert.equal(resolveFlags({}).FF_BULK_EFILING, false);
  });

  it("keeps a flag released everywhere on, with or without FF_ALPHA_RELEASE", () => {
    assert.equal(resolveFlags({}).FF_SIGNED_COPY_UPLOAD, true);
    assert.equal(resolveFlags({ FF_ALPHA_RELEASE: "false" }).FF_SIGNED_COPY_UPLOAD, true);
    assert.equal(resolveFlags({ FF_ALPHA_RELEASE: "true" }).FF_SIGNED_COPY_UPLOAD, true);
  });

  it("answers every declared flag, and nothing else", () => {
    const flags = resolveFlags({ FF_ALPHA_RELEASE: "true" });
    assert.deepEqual(Object.keys(flags).sort(), Object.keys(FLAGS).sort());
  });
});

describe("shownBy", () => {
  const items = [
    { id: "home" },
    { id: "cases", flag: "FF_CASES" as const },
    { id: "file-case" },
    { id: "people", flag: "FF_PEOPLE" as const },
  ];

  it("drops entries whose flag is off and keeps entries with no flag, in order", () => {
    assert.deepEqual(
      shownBy(items, FLAGS_OFF).map((item) => item.id),
      ["home", "file-case"],
    );
  });

  it("keeps every entry when the flags are on", () => {
    const on = resolveFlags({ FF_ALPHA_RELEASE: "true" });
    assert.deepEqual(
      shownBy(items, on).map((item) => item.id),
      ["home", "cases", "file-case", "people"],
    );
  });
});

describe("FLAGS_OFF", () => {
  it("has every alpha-release flag off, and only flags released everywhere on", () => {
    for (const [name, on] of Object.entries(FLAGS_OFF) as [keyof typeof FLAGS, boolean][]) {
      assert.equal(on, FLAGS[name].source === "on", name);
    }
  });
});
