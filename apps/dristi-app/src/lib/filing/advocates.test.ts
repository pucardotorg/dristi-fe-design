import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ApiError } from "@/lib/api";

import {
  advocateAddedElsewhere,
  advocateChanged,
  endAdvocate,
  saveAdvocate,
  withoutComplainant,
} from "./advocates";
import { blankAdvocate } from "./blank";
import type { Advocate } from "./types";

type Call = { op: "add"; advocateId: string; clients: string[] } | { op: "end"; id: string };

function fakeApi(opts: { failAdd?: boolean; goneIds?: string[] } = {}) {
  const calls: Call[] = [];
  let next = 0;
  return {
    calls,
    api: {
      async addAdvocate(_caseId: string, advocateId: string, clients: string[]) {
        calls.push({ op: "add", advocateId, clients });
        if (opts.failAdd) throw new Error("refused");
        return clients.map(() => `r${++next}`);
      },
      async endRepresentation(_caseId: string, id: string) {
        calls.push({ op: "end", id });
        if (opts.goneIds?.includes(id)) {
          throw new ApiError({ kind: "http", status: 404, message: "Not found" });
        }
      },
    },
  };
}

describe("saveAdvocate", () => {
  it("adds one representation per client the first time", async () => {
    const { api, calls } = fakeApi();
    const result = await saveAdvocate(api, "case-1", "adv-1", ["c1", "c2"], {});
    assert.deepEqual(calls, [{ op: "add", advocateId: "adv-1", clients: ["c1", "c2"] }]);
    assert.deepEqual(result.representations, { c1: "r1", c2: "r2" });
    assert.equal(advocateChanged("adv-1", ["c2", "c1"], result), false);
  });

  it("ends the representation of a client dropped and adds one for a client added", async () => {
    const { api, calls } = fakeApi();
    const saved = { savedAdvocateId: "adv-1", representations: { c1: "r8", c2: "r9" } };
    const result = await saveAdvocate(api, "case-1", "adv-1", ["c1", "c3"], saved);
    assert.deepEqual(calls, [
      { op: "end", id: "r9" },
      { op: "add", advocateId: "adv-1", clients: ["c3"] },
    ]);
    assert.deepEqual(result.representations, { c1: "r8", c3: "r1" });
  });

  it("replaces every representation when another advocate is chosen", async () => {
    const { api, calls } = fakeApi();
    const saved = { savedAdvocateId: "adv-1", representations: { c1: "r8" } };
    const result = await saveAdvocate(api, "case-1", "adv-2", ["c1"], saved);
    assert.deepEqual(calls, [
      { op: "end", id: "r8" },
      { op: "add", advocateId: "adv-2", clients: ["c1"] },
    ]);
    assert.deepEqual(result, { savedAdvocateId: "adv-2", representations: { c1: "r1" } });
  });

  it("treats a representation the backend no longer has as already ended", async () => {
    const { api } = fakeApi({ goneIds: ["r9"] });
    const saved = { savedAdvocateId: "adv-1", representations: { c1: "r8", c2: "r9" } };
    const result = await saveAdvocate(api, "case-1", "adv-1", ["c1"], saved);
    assert.equal(result.error, undefined);
    assert.deepEqual(result.representations, { c1: "r8" });
  });

  it("on a failed add, records only what is on the case", async () => {
    const { api } = fakeApi({ failAdd: true });
    const saved = { savedAdvocateId: "adv-1", representations: { c1: "r8" } };
    const result = await saveAdvocate(api, "case-1", "adv-1", ["c1", "c2"], saved);
    assert.ok(result.error);
    assert.deepEqual(result.representations, { c1: "r8" });
    assert.equal(advocateChanged("adv-1", ["c1", "c2"], result), true);
  });
});

describe("endAdvocate", () => {
  it("ends every representation the advocate holds", async () => {
    const { api, calls } = fakeApi();
    await endAdvocate(api, "case-1", { representations: { c1: "r1", c2: "r2" } });
    assert.deepEqual(calls, [
      { op: "end", id: "r1" },
      { op: "end", id: "r2" },
    ]);
  });
});

describe("withoutComplainant", () => {
  it("drops the removed complainant and moves the later ones up", () => {
    const advocates = [
      { id: "x", name: "", barNumber: "", forComplainants: [0, 1, 2] },
      { id: "y", name: "", barNumber: "", forComplainants: [2] },
      { id: "z", name: "", barNumber: "", forComplainants: [1] },
    ];
    withoutComplainant(advocates, 1);
    assert.deepEqual(
      advocates.map((a) => a.forComplainants),
      [[0, 1], [1], []],
    );
  });
});

describe("advocateAddedElsewhere", () => {
  const row = (id: string, barNumber: string, advocateId?: string): Advocate => ({
    ...blankAdvocate(),
    id,
    barNumber,
    advocateId,
  });
  const rows = [row("r1", "K/1234/5678", "adv-1"), row("r2", " g/0421/2004 "), row("r3", "")];

  it("offers an advocate on another row as already added", () => {
    assert.equal(
      advocateAddedElsewhere(rows, "r3", { advocateId: "adv-1", barNumber: "K/1234/5678" }),
      true,
    );
  });

  it("matches a row not found through the search yet by bar number, ignoring case and spaces", () => {
    assert.equal(
      advocateAddedElsewhere(rows, "r3", { advocateId: "adv-9", barNumber: "G/0421/2004" }),
      true,
    );
  });

  it("does not count the row being filled in, a different advocate, or an empty row", () => {
    assert.equal(
      advocateAddedElsewhere(rows, "r1", { advocateId: "adv-1", barNumber: "K/1234/5678" }),
      false,
    );
    assert.equal(
      advocateAddedElsewhere(rows, "r3", { advocateId: "adv-2", barNumber: "K/9999/0000" }),
      false,
    );
    assert.equal(advocateAddedElsewhere(rows, "r1", { barNumber: "" }), false);
  });
});
