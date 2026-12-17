import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { CASES } from "./fixtures";
import { PARTY_CASES } from "./party-cases";
import { participantsFile } from "./parties";

describe("participantsFile", () => {
  /* The builder throws on a name missing from the party register, so a case
     added without its parties breaks its Parties tab. The litigant's three
     cases did, until Dec 17. */
  it("builds the Parties tab for every demo case, advocate's and litigant's", () => {
    for (const record of [...CASES, ...PARTY_CASES]) {
      assert.doesNotThrow(() => participantsFile(record), record.id);
    }
  });

  it("shows the litigant as a party in person, and as the PoA holder for her mother", () => {
    const own = participantsFile(PARTY_CASES.find((r) => r.id === "lt-2201")!);
    assert.equal(own.litigants.find((p) => p.name === "Anjali Nair")?.partyInPerson, true);

    const mothers = participantsFile(PARTY_CASES.find((r) => r.id === "lt-2203")!);
    assert.equal(
      mothers.litigants.find((p) => p.name === "Leela Nair")?.powerOfAttorneyHolder,
      "Anjali Nair",
    );
  });
});
