import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { blankComplainant, createBlankDraft } from "./blank";
import {
  attachSignedCopy,
  confirmationsOnCopy,
  confirmedOnCopy,
  confirmerMobileConflict,
  confirmerNumberField,
  detachSignedCopy,
  hasSendableNumber,
  setConfirmerMobile,
  verifyConfirmationOtp,
} from "./paper-signing";
import { phoneConfirmers } from "./selectors";
import type { FilingDraft } from "./types";

function draft(): FilingDraft {
  const d = createBlankDraft("draft-paper");
  d.complainants[0].name = "Zeenath Beevi";
  return d;
}

describe("paper signing: adding a missing number in the signing window", () => {
  it("writes an individual's number to the complainant's own field", () => {
    const d = draft();
    const [person] = phoneConfirmers(d);
    assert.equal(hasSendableNumber(person), false);

    setConfirmerMobile(d, person.id, "9847012345");
    assert.equal(d.complainants[0].mobile, "9847012345");
    assert.equal(hasSendableNumber(phoneConfirmers(d)[0]), true);
  });

  it("writes a PoA holder's number to the holder, not the complainant", () => {
    const d = draft();
    d.complainants[0].poa = "yes";
    d.complainants[0].mobile = "9847012345";
    const [person] = phoneConfirmers(d);
    assert.deepEqual(confirmerNumberField(d, person.id), { kind: "poa-holder", index: 0 });

    setConfirmerMobile(d, person.id, "9847055555");
    assert.equal(d.complainants[0].poaHolder.mobile, "9847055555");
    assert.equal(d.complainants[0].mobile, "9847012345");
  });

  it("writes an institution's number to its authorised representative", () => {
    const d = draft();
    d.complainants[0].type = "institution";
    const [person] = phoneConfirmers(d);
    setConfirmerMobile(d, person.id, "9847066666");
    assert.equal(d.complainants[0].rep.mobile, "9847066666");
    assert.equal(confirmerMobileConflict(d, person.id), undefined);
  });

  it("reports a number an earlier complainant already has", () => {
    const d = draft();
    d.complainants[0].mobile = "9847012345";
    d.complainants.push({ ...blankComplainant(), name: "Rajan Pillai" });
    const second = phoneConfirmers(d)[1];
    setConfirmerMobile(d, second.id, "9847012345");
    assert.deepEqual(confirmerMobileConflict(d, second.id), {
      other: { role: "complainant", complainant: 0 },
      onPoaHolderField: false,
    });
  });

  it("leaves an unknown row alone", () => {
    const d = draft();
    setConfirmerMobile(d, "sig-c-nobody", "9847012345");
    assert.equal(d.complainants[0].mobile, "");
    assert.equal(confirmerNumberField(d, "sig-c-nobody"), null);
  });
});

describe("paper signing: the OTP on a draft with no backend case", () => {
  it("takes any 6 digits and nothing else", async () => {
    const d = draft();
    d.complainants[0].mobile = "9847012345";
    const [person] = phoneConfirmers(d);
    assert.equal(await verifyConfirmationOtp(d, person, "000000"), true);
    assert.equal(await verifyConfirmationOtp(d, person, "12345"), false);
  });
});

describe("paper signing: a confirmation belongs to one signed copy", () => {
  const copy = (id: string) => ({
    id,
    name: `${id}.pdf`,
    size: 2000,
    type: "application/pdf",
    ext: "PDF",
  });

  function confirmedDraft(): FilingDraft {
    const d = draft();
    d.complainants[0].mobile = "9847012345";
    const [person] = phoneConfirmers(d);
    d.sign.confirmed[person.id] = { mobileTail: "2345", at: "2026-12-10T06:00:00.000Z" };
    return d;
  }

  it("counts nothing as confirmed while no copy is attached", () => {
    const d = confirmedDraft();
    const [person] = phoneConfirmers(d);
    assert.equal(confirmedOnCopy(d, person), false);
    assert.equal(confirmationsOnCopy(d), 0);
  });

  it("clears every confirmation when a copy is attached or replaced", () => {
    const d = confirmedDraft();
    attachSignedCopy(d, copy("first"));
    const [person] = phoneConfirmers(d);
    assert.equal(confirmedOnCopy(d, person), false);

    d.sign.confirmed[person.id] = { mobileTail: "2345", at: "2026-12-10T06:05:00.000Z" };
    assert.equal(confirmationsOnCopy(d), 1);
    attachSignedCopy(d, copy("second"));
    assert.equal(d.sign.signedCopy?.id, "second");
    assert.equal(confirmationsOnCopy(d), 0);
  });

  it("clears the copy and its confirmations when the copy is removed", () => {
    const d = confirmedDraft();
    attachSignedCopy(d, copy("first"));
    const [person] = phoneConfirmers(d);
    d.sign.confirmed[person.id] = { mobileTail: "2345", at: "2026-12-10T06:05:00.000Z" };
    detachSignedCopy(d);
    assert.equal(d.sign.signedCopy, null);
    assert.deepEqual(d.sign.confirmed, {});
  });
});
