import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { CASES } from "./fixtures";
import { PARTY_CASES } from "./party-cases";
import { numberedPeople, participantIds, participantsFile } from "./parties";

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

  /* PTY-53: a number comes by order, to any party or witness. */
  it("leaves a witness unnumbered until an order gives one", () => {
    const file = participantsFile(CASES.find((r) => r.id === "c-1001")!);
    const rajan = file.witnesses.find((w) => w.name === "Rajan Kuriakose");
    assert.equal(rajan?.number, undefined);
    assert.equal(file.witnesses.find((w) => w.name === "Benny Alexander")?.number, "PW-1");
  });

  it("numbers a complainant who has given evidence in her side's series", () => {
    const record = CASES.find((r) => r.id === "c-1005")!;
    const file = participantsFile(record);
    assert.equal(file.litigants.find((p) => p.name === "Ayesha Rahman")?.witnessNumber, "PW-1");
    assert.deepEqual(
      numberedPeople(record)
        .filter((person) => person.numberIndex !== undefined)
        .map(({ side, numberIndex }) => ({ side, numberIndex })),
      [{ side: "complainant", numberIndex: 1 }],
    );
  });

  /* PTY-42: juniors and clerks with access, with their ID and whose office. */
  it("lists office members with their ID and office, and lets the list select them", () => {
    const file = participantsFile(CASES.find((r) => r.id === "c-1001")!);
    const clerk = file.supportPeople.find((p) => p.name === "Suresh Kumar");
    assert.equal(clerk?.role, "Clerk");
    assert.equal(clerk?.registrationId, "CLK/0412/2021");
    assert.deepEqual(clerk?.advocates, ["Adv. Ramesh Menon"]);
    assert.ok(clerk && participantIds(file).includes(clerk.id));
  });
});
