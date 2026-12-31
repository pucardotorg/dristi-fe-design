import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  blankAccused,
  blankAddressBlock,
  blankComplainant,
  blankContact,
  blankRepresentative,
  blankWitness,
} from "./blank";
import type { ParticipantPatch, PartyInput, PartyRole, WitnessInput } from "./data/cases-api";
import {
  accusedBodies,
  complainantBodies,
  partyBodyHasContent,
  partyChanged,
  patchFor,
  poaHolderBody,
  saveParty,
  savePoaHolder,
  selfComplainantId,
  witnessBodies,
} from "./parties";

const addr = {
  line1: "12 MG Road",
  city: "Kollam",
  pin: "691001",
  district: "Kollam",
  state: "Kerala",
};

function complainant() {
  const c = blankComplainant();
  c.name = " Asha Menon ";
  c.mobile = "9876543210";
  c.email = "asha@example.com";
  c.age = "42";
  c.gender = "female";
  c.res = { ...addr };
  return c;
}

function accused() {
  const a = blankAccused();
  a.name = "Ravi Kumar";
  a.contacts = [{ mobile: "9123456780", email: "" }];
  a.addresses = [{ addr: { ...addr }, police: "Kollam East" }];
  a.jurisdiction = "yes";
  return a;
}

describe("complainantBodies", () => {
  it("sends an individual as a person, with a +91 mobile and the residence address", () => {
    const [body] = complainantBodies(complainant());
    assert.deepEqual(body.person, { name: "Asha Menon", age: 42, gender: "FEMALE" });
    assert.deepEqual(body.mobile_numbers, ["+919876543210"]);
    assert.deepEqual(body.email_addresses, ["asha@example.com"]);
    assert.deepEqual(body.addresses, [
      {
        line1: "12 MG Road",
        city: "Kollam",
        pincode: "691001",
        district: "Kollam",
        state: "Kerala",
      },
    ]);
    assert.equal(body.is_party_in_person, false);
    assert.equal(body.institution, undefined);
  });

  it("leaves out a blank residence address instead of sending an empty one", () => {
    const c = complainant();
    c.res = { line1: "", city: "", pin: "", district: "", state: "" };
    const [body] = complainantBodies(c);
    assert.equal("addresses" in body, false);
  });

  it("sends a different permanent address as its own field, not in additional details", () => {
    const c = complainant();
    c.permSame = "no";
    c.perm = { ...addr, line1: "4 Beach Road" };
    const [body] = complainantBodies(c);
    assert.equal(body.permanent_address?.line1, "4 Beach Road");
    assert.deepEqual(body.additional_details, {});
    assert.equal(patchFor(body).permanent_address?.line1, "4 Beach Road");
  });

  it("sends no permanent address when it is the same, and clears a saved one", () => {
    const c = complainant();
    c.permSame = "yes";
    c.perm = { ...addr, line1: "4 Beach Road" };
    const [body] = complainantBodies(c);
    assert.equal("permanent_address" in body, false);
    assert.equal(patchFor(body).permanent_address, null);
  });

  it("never sends an institution's patch a permanent address", () => {
    const c = complainant();
    c.type = "institution";
    const [body] = complainantBodies(c);
    assert.equal("permanent_address" in patchFor(body), false);
  });

  it("keeps disability on the person as yes or no, not in additional details", () => {
    const c = complainant();
    c.differentlyAbled = "yes";
    const [body] = complainantBodies(c);
    assert.equal(body.person?.disability_status, true);
    assert.deepEqual(body.additional_details, {});
    c.differentlyAbled = "no";
    assert.equal(complainantBodies(c)[0].person?.disability_status, false);
  });

  it("says whether an individual gave a power of attorney, so the holder's ID is asked for", () => {
    const c = complainant();
    c.poa = "yes";
    const [given] = complainantBodies(c);
    assert.equal(given.poa_given, true);
    assert.equal(patchFor(given).poa_given, true);
    c.poa = "no";
    const [notGiven] = complainantBodies(c);
    assert.equal(notGiven.poa_given, false);
    assert.equal(patchFor(notGiven).poa_given, false);
  });

  it("never sends an institution's answer to the power-of-attorney question", () => {
    const c = complainant();
    c.type = "institution";
    c.poa = "yes";
    const [body] = complainantBodies(c);
    assert.equal("poa_given" in body, false);
    assert.equal("poa_given" in patchFor(body), false);
  });

  it("marks a party in person", () => {
    const c = complainant();
    c.pip = "yes";
    assert.equal(complainantBodies(c)[0].is_party_in_person, true);
  });

  it("sends the party-in-person affidavit only when appearing in person", () => {
    const c = complainant();
    c.affidavit = "<p>I, Asha Menon, wish to appear in person.</p>";
    c.pip = "no";
    const [withAdvocate] = complainantBodies(c);
    assert.equal("party_in_person_affidavit" in withAdvocate, false);
    assert.equal(patchFor(withAdvocate).party_in_person_affidavit, null);

    c.pip = "yes";
    const [inPerson] = complainantBodies(c);
    assert.equal(inPerson.party_in_person_affidavit, c.affidavit);
    assert.equal(patchFor(inPerson).party_in_person_affidavit, c.affidavit);
  });

  it("sends an institution's affidavit too", () => {
    const c = complainant();
    c.type = "institution";
    c.pip = "yes";
    c.affidavit = "<p>The company appears in person.</p>";
    assert.equal(complainantBodies(c)[0].party_in_person_affidavit, c.affidavit);
  });

  it("sends no affidavit the editor left empty, since the backend refuses it", () => {
    const c = complainant();
    c.pip = "yes";
    for (const empty of ["", "<p><br></p>", "<p>&nbsp;</p>", "<p> </p>"]) {
      c.affidavit = empty;
      assert.equal("party_in_person_affidavit" in complainantBodies(c)[0], false, empty);
    }
  });

  it("never sends an accused's patch an affidavit", () => {
    assert.equal("party_in_person_affidavit" in patchFor(accusedBodies(accused())[0]), false);
  });

  it("sends an institution with its PAN, and its representative as the person", () => {
    const c = blankComplainant();
    c.type = "institution";
    c.entType = "private-limited";
    c.entName = "Kollam Traders Pvt Ltd";
    c.entCinPan = "abcde1234f";
    c.entAddr = { ...addr };
    c.rep = {
      ...blankRepresentative(),
      name: "Meera Nair",
      designation: "Director",
      mobile: "9000000001",
    };
    const [body] = complainantBodies(c);
    assert.equal(body.institution?.entity_type, "PRIVATE_LIMITED_COMPANY");
    assert.equal(body.institution?.entity_name, "Kollam Traders Pvt Ltd");
    assert.equal(body.institution?.pan, "ABCDE1234F");
    assert.equal(body.institution?.addresses?.[0].line1, "12 MG Road");
    assert.equal(body.person?.name, "Meera Nair");
    assert.equal(body.designation, "Director");
    // The representative's own number, outside the institution.
    assert.deepEqual(body.mobile_numbers, ["+919000000001"]);
    assert.equal(body.institution?.mobile_numbers, undefined);
  });

  /** An institution complainant with everything the backend needs except its CIN/PAN. */
  function institution(cinPan: string, skippedAt: string | null = null) {
    const c = blankComplainant();
    c.type = "institution";
    c.entType = "private-limited";
    c.entName = "Kollam Traders Pvt Ltd";
    c.entCinPan = cinPan;
    c.entCinPanSkippedAt = skippedAt;
    c.entAddr = { ...addr };
    return complainantBodies(c)[0];
  }

  it("sends the declaration, not a number, when the filer skipped the CIN/PAN", () => {
    // A number left over from before the skip is not sent with it.
    const body = institution("ABCDE1234F", "2026-11-02T10:00:00.000Z");
    assert.equal(body.institution?.pan_cin_skip_declared, true);
    assert.equal(body.institution?.pan, undefined);
  });

  it("sends no CIN or PAN when none is whole and none is declared", () => {
    for (const typed of ["", "ABCDE12"]) {
      const body = institution(typed);
      assert.equal(body.institution?.pan, undefined, typed);
      assert.equal(body.institution?.cin, undefined, typed);
      assert.equal(body.institution?.pan_cin_skip_declared, undefined, typed);
    }
  });

  it("sends a 21-character CIN as a CIN", () => {
    const body = institution("U12345KL2020PTC123456");
    assert.equal(body.institution?.cin, "U12345KL2020PTC123456");
  });
});

describe("accusedBodies", () => {
  it("sends an individual with their contacts and the address's police station", () => {
    const [body] = accusedBodies(accused());
    assert.deepEqual(body.person, { name: "Ravi Kumar" });
    assert.deepEqual(body.mobile_numbers, ["+919123456780"]);
    assert.equal("email_addresses" in body, false);
    assert.equal(body.addresses?.[0].police_station, "Kollam East");
    assert.equal(body.resides_within_jurisdiction, true);
    assert.deepEqual(body.additional_details, {});
  });

  it("sends whether the accused resides within the jurisdiction, and patches it", () => {
    const a = accused();
    a.jurisdiction = "no";
    const [body] = accusedBodies(a);
    assert.equal(body.resides_within_jurisdiction, false);
    assert.equal(patchFor(body).resides_within_jurisdiction, false);
  });

  it("does not send the jurisdiction answer for a complainant", () => {
    const [body] = complainantBodies(complainant());
    assert.equal("resides_within_jurisdiction" in body, false);
    assert.equal("resides_within_jurisdiction" in patchFor(body), false);
    assert.equal("contact_details_unknown_declared" in patchFor(body), false);
  });

  it("sends the no-contact declaration while the accused has no phone or email", () => {
    const a = accused();
    a.contacts = [{ mobile: "", email: "" }];
    assert.equal("contact_details_unknown_declared" in accusedBodies(a)[0], false);
    a.contactUnknownDeclaredAt = "2026-11-03T10:00:00.000Z";
    const [body] = accusedBodies(a);
    assert.equal(body.contact_details_unknown_declared, true);
    assert.equal(patchFor(body).contact_details_unknown_declared, true);
  });

  it("withdraws the declaration once a phone or email is added", () => {
    const a = accused();
    a.contactUnknownDeclaredAt = "2026-11-03T10:00:00.000Z";
    const [body] = accusedBodies(a);
    assert.equal("contact_details_unknown_declared" in body, false);
    assert.equal(patchFor(body).contact_details_unknown_declared, false);
  });

  it("declares an institution's contacts unknown on the institution, not the participant", () => {
    const a = accused();
    a.type = "institution";
    a.contacts = [{ mobile: "", email: "" }];
    a.contactUnknownDeclaredAt = "2026-11-03T10:00:00.000Z";
    // Nobody summoned yet: the institution alone.
    const [body] = accusedBodies(a);
    assert.equal(body.institution?.contact_details_unknown_declared, true);
    // Never on the participant, which has no person for the declaration to belong to.
    assert.equal("contact_details_unknown_declared" in body, false);
    // The PATCH carries it in institution_contacts, and nothing at the participant level.
    const patch = patchFor(body);
    assert.equal(patch.institution_contacts?.contact_details_unknown_declared, true);
    assert.equal("contact_details_unknown_declared" in patch, false);
    assert.equal("contact_details_unknown_declared" in (patch.institution ?? {}), false);
  });

  it("withdraws an institution's declaration in institution_contacts once a contact is added", () => {
    const a = accused();
    a.type = "institution";
    a.contacts = [{ mobile: "9000000009", email: "" }];
    a.contactUnknownDeclaredAt = "2026-11-03T10:00:00.000Z";
    const [body] = accusedBodies(a);
    assert.equal("contact_details_unknown_declared" in (body.institution ?? {}), false);
    assert.equal(patchFor(body).institution_contacts?.contact_details_unknown_declared, false);
  });

  it("declares both the institution's and a summoned person's contacts unknown", () => {
    const a = accused();
    a.type = "institution";
    a.contacts = [{ mobile: "", email: "" }];
    a.reps = [{ ...blankRepresentative(), name: "A", designation: "Director" }];
    a.contactUnknownDeclaredAt = "2026-11-03T10:00:00.000Z";
    const [body] = accusedBodies(a);
    assert.equal(body.institution?.contact_details_unknown_declared, true);
    assert.equal(body.contact_details_unknown_declared, true);
    const patch = patchFor(body);
    assert.equal(patch.institution_contacts?.contact_details_unknown_declared, true);
    assert.equal(patch.contact_details_unknown_declared, true);
  });

  it("sends the declaration for every person summoned for an institution", () => {
    const a = accused();
    a.type = "institution";
    a.contacts = [{ mobile: "", email: "" }];
    a.reps = [
      { ...blankRepresentative(), name: "A", designation: "Director" },
      { ...blankRepresentative(), name: "B", designation: "Manager" },
    ];
    a.contactUnknownDeclaredAt = "2026-11-03T10:00:00.000Z";
    const bodies = accusedBodies(a);
    assert.equal(bodies.length, 2);
    assert.ok(bodies.every((b) => b.contact_details_unknown_declared === true));
  });

  it("leaves the declaration off a person summoned who gives their own phone", () => {
    const a = accused();
    a.type = "institution";
    a.contacts = [{ mobile: "", email: "" }];
    a.reps = [
      { ...blankRepresentative(), name: "A", designation: "Director", mobile: "9000000001" },
      { ...blankRepresentative(), name: "B", designation: "Manager" },
    ];
    a.contactUnknownDeclaredAt = "2026-11-03T10:00:00.000Z";
    const [withPhone, without] = accusedBodies(a);
    // The backend refuses the declaration alongside any phone or email.
    assert.equal("contact_details_unknown_declared" in withPhone, false);
    assert.equal(patchFor(withPhone).contact_details_unknown_declared, false);
    assert.equal(without.contact_details_unknown_declared, true);
  });

  it("sends every contact and address in the lists, in the form's order", () => {
    const a = accused();
    a.contacts.push({ mobile: "9123456781", email: "ravi@example.com" });
    a.addresses.push({ addr: { ...addr, line1: "Shop 3, Main Bazaar" }, police: "Kollam West" });
    const [body] = accusedBodies(a);
    assert.deepEqual(body.mobile_numbers, ["+919123456780", "+919123456781"]);
    assert.deepEqual(body.email_addresses, ["ravi@example.com"]);
    assert.deepEqual(
      body.addresses?.map((x) => x.police_station),
      ["Kollam East", "Kollam West"],
    );
    assert.deepEqual(body.additional_details, {});
  });

  it("skips empty contact rows and blank address blocks", () => {
    const a = accused();
    a.contacts.unshift(blankContact());
    a.addresses.unshift(blankAddressBlock());
    const [body] = accusedBodies(a);
    assert.deepEqual(body.mobile_numbers, ["+919123456780"]);
    assert.deepEqual(
      body.addresses?.map((x) => x.line1),
      ["12 MG Road"],
    );
  });

  it("sends a number or email typed twice once, since the backend refuses repeats", () => {
    const a = accused();
    a.contacts = [
      { mobile: "9123456780", email: "Ravi@Example.com" },
      { mobile: "+91 91234 56780", email: "ravi@example.com" },
    ];
    const [body] = accusedBodies(a);
    assert.deepEqual(body.mobile_numbers, ["+919123456780"]);
    assert.deepEqual(body.email_addresses, ["Ravi@Example.com"]);
  });

  it("puts an institution's contacts inside it, and the people summoned's own outside", () => {
    const a = accused();
    a.type = "institution";
    a.entType = "llp";
    a.name = "Ravi & Sons LLP";
    a.contacts = [{ mobile: "0474 2233445", email: "legal@ravisons.in" }];
    a.reps = [
      {
        ...blankRepresentative(),
        name: "Ravi Kumar",
        designation: "Partner",
        mobile: "9123456780",
        addr: { ...addr },
        police: "Kollam West",
      },
    ];
    const [body] = accusedBodies(a);
    assert.deepEqual(body.institution?.mobile_numbers, ["0474 2233445"]);
    assert.deepEqual(body.institution?.email_addresses, ["legal@ravisons.in"]);
    assert.equal(body.institution?.addresses?.[0].police_station, "Kollam East");
    assert.deepEqual(body.mobile_numbers, ["+919123456780"]);
    // Their address is their own case contact, with its police station.
    assert.equal(body.addresses?.[0].line1, "12 MG Road");
    assert.equal(body.addresses?.[0].police_station, "Kollam West");
    assert.deepEqual(body.additional_details, {});
  });

  it("sends a summoned person's address without a police station when none is given", () => {
    const a = accused();
    a.type = "institution";
    a.entType = "llp";
    a.name = "Ravi & Sons LLP";
    a.reps = [
      { ...blankRepresentative(), name: "Ravi Kumar", designation: "Partner", addr: { ...addr } },
    ];
    const [body] = accusedBodies(a);
    assert.equal(body.addresses?.[0].line1, "12 MG Road");
    assert.ok(!("police_station" in (body.addresses?.[0] ?? {})));
  });

  it("sends no contacts outside an institution with nobody summoned for it", () => {
    const a = accused();
    a.type = "institution";
    a.entType = "llp";
    a.reps = [];
    const [body] = accusedBodies(a);
    assert.equal("mobile_numbers" in body, false);
    assert.equal("addresses" in body, false);
    assert.deepEqual(body.institution?.mobile_numbers, ["9123456780"]);
  });

  it("saves an institution once per person summoned for it (S-141)", () => {
    const a = accused();
    a.type = "institution";
    a.entType = "partnership";
    a.name = "Ravi & Sons";
    a.reps = [
      { ...blankRepresentative(), name: "Ravi Kumar", designation: "Partner" },
      { ...blankRepresentative(), name: "Sunil Kumar", designation: "Partner" },
      blankRepresentative(),
    ];
    const bodies = accusedBodies(a);
    assert.equal(bodies.length, 2);
    for (const body of bodies) {
      assert.equal(body.institution?.entity_name, "Ravi & Sons");
      assert.equal(body.institution?.entity_type, "PARTNERSHIP_FIRM");
      assert.equal(body.designation, "Partner");
    }
    assert.deepEqual(
      bodies.map((b) => b.person?.name),
      ["Ravi Kumar", "Sunil Kumar"],
    );
  });

  it("sends an institution alone when nobody is named for it", () => {
    const a = accused();
    a.type = "institution";
    a.entType = "llp";
    const [body] = accusedBodies(a);
    assert.equal(body.person, undefined);
    assert.equal(body.institution?.entity_type, "LLP");
  });
});

describe("witnessBodies", () => {
  function witness() {
    const w = blankWitness();
    w.fullName = "Suresh Pillai";
    w.designation = "Branch manager";
    w.age = "51";
    w.prove = "The cheque was presented and returned unpaid.";
    w.contacts = [{ mobile: "9000000002", email: "" }];
    w.addresses = [{ addr: { ...addr }, police: "Kollam East" }];
    return w;
  }

  it("sends the witness as the complainant's, with their designation", () => {
    const [body] = witnessBodies(witness());
    assert.deepEqual(body.person, { name: "Suresh Pillai", age: 51 });
    assert.deepEqual(body.mobile_numbers, ["+919000000002"]);
    assert.equal(body.side, "COMPLAINANT");
    assert.equal(body.designation, "Branch manager");
    assert.equal(body.what_will_witness_prove, "The cheque was presented and returned unpaid.");
    assert.equal(body.addresses?.[0].police_station, "Kollam East");
    assert.deepEqual(body.additional_details, {});
  });

  it("names a witness known only by designation", () => {
    const w = witness();
    w.fullName = "";
    const [body] = witnessBodies(w);
    assert.equal(body.person.name, "Branch manager");
  });

  it("omits a blank witness address rather than sending an empty one", () => {
    const w = witness();
    w.addresses = [blankAddressBlock()];
    const [body] = witnessBodies(w);
    assert.equal("addresses" in body, false);
  });

  it("leaves out a mobile number that cannot be an Indian mobile", () => {
    const a = accused();
    a.contacts = [{ mobile: "5123456789", email: "" }];
    assert.equal("mobile_numbers" in accusedBodies(a)[0], false);

    const w = witness();
    w.contacts = [{ mobile: "98765", email: "" }];
    assert.equal("mobile_numbers" in witnessBodies(w)[0], false);
  });

  it("saves a witness with no mobile number", () => {
    const w = witness();
    w.contacts = [blankContact()];
    const [body] = witnessBodies(w);
    assert.equal("mobile_numbers" in body, false);
    assert.deepEqual(patchFor(body).mobile_numbers, []);
  });

  it("saves a witness without what they will prove, still as the complainant's", () => {
    const w = witness();
    w.prove = "  ";
    const [body] = witnessBodies(w);
    assert.equal(body.side, "COMPLAINANT");
    assert.equal("what_will_witness_prove" in body, false);
  });

  it("patches a witness with its own fields, not a party in person's", () => {
    const patch = patchFor(witnessBodies(witness())[0]);
    assert.equal("is_party_in_person" in patch, false);
    assert.equal(patch.designation_at_filing, "Branch manager");
    assert.equal(patch.side, "COMPLAINANT");
    assert.equal(patch.what_will_witness_prove, "The cheque was presented and returned unpaid.");
  });

  it("patches, rather than replaces, a witness whose statement changed", async () => {
    const { api, calls } = fakeApi();
    const w = witness();
    const saved = {
      caseParticipantIds: ["w1"],
      savedBodies: witnessBodies(w).map((b) => JSON.stringify(b)),
    };
    w.prove = "The notice was served.";
    await saveParty(api, "case-1", "witnesses", witnessBodies(w), saved);
    assert.deepEqual(
      calls.map((x) => x.op),
      ["update"],
    );
  });
});

describe("partyBodyHasContent", () => {
  it("is false for a party the filer has not begun, true once a name is typed", () => {
    assert.equal(partyBodyHasContent(complainantBodies(blankComplainant())[0]), false);
    assert.equal(partyBodyHasContent(accusedBodies(blankAccused())[0]), false);
    assert.equal(partyBodyHasContent(witnessBodies(blankWitness())[0]), false);
    assert.equal(partyBodyHasContent(complainantBodies(complainant())[0]), true);
    assert.equal(
      partyBodyHasContent(witnessBodies({ ...blankWitness(), designation: "Manager" })[0]),
      true,
    );
  });

  it("is true once a party has only an address or a contact, no name yet", () => {
    const c = blankComplainant();
    c.res = { ...addr };
    assert.equal(partyBodyHasContent(complainantBodies(c)[0]), true);
  });

  it("is true for an institution with only a type chosen", () => {
    const c = blankComplainant();
    c.type = "institution";
    c.entType = "private-limited";
    assert.equal(partyBodyHasContent(complainantBodies(c)[0]), true);
  });
});

describe("phone numbers", () => {
  it("sends a person's mobile typed with its country code and spaces in E.164", () => {
    const c = complainant();
    c.mobile = "+91 98765 43210";
    assert.deepEqual(complainantBodies(c)[0].mobile_numbers, ["+919876543210"]);
  });

  it("leaves a person's number that cannot be an Indian mobile out of the save", () => {
    const c = complainant();
    c.mobile = "5123456789";
    assert.equal("mobile_numbers" in complainantBodies(c)[0], false);
  });

  it("sends an institution's landline as typed, for the backend to judge", () => {
    const a = accused();
    a.type = "institution";
    a.entType = "llp";
    a.reps = [];
    a.contacts = [{ mobile: "0474 2233445", email: "" }];
    assert.deepEqual(accusedBodies(a)[0].institution?.mobile_numbers, ["0474 2233445"]);
  });
});

describe("patchFor", () => {
  const company = {
    institution: {
      entity_type: "LLP",
      entity_name: "Kollam Traders",
      mobile_numbers: ["0474 2233445"],
      addresses: [{ line1: "12 MG Road" }],
    },
    is_party_in_person: false,
    additional_details: {},
  };

  it("names an institution alone by its entity name, with its contacts on their own", () => {
    const patch = patchFor(company);
    assert.equal(patch.name_at_filing, "Kollam Traders");
    assert.equal("designation_at_filing" in patch, false);
    assert.equal("mobile_numbers" in patch, false);
    assert.deepEqual(patch.institution_contacts?.mobile_numbers, ["0474 2233445"]);
    assert.deepEqual(patch.institution_contacts?.email_addresses, []);
    // Never the same list in both, which the backend refuses.
    assert.equal(patch.institution && "mobile_numbers" in patch.institution, false);
  });

  it("sends the contacts-unknown declaration for an accused institution only (E07023)", () => {
    // A complainant institution: the backend refuses the key on it, even as `false`.
    const complainantPatch = patchFor(company);
    assert.equal(
      "contact_details_unknown_declared" in (complainantPatch.institution_contacts ?? {}),
      false,
    );

    const a = accused();
    a.type = "institution";
    a.entType = "llp";
    a.reps = [];
    const accusedPatch = patchFor(accusedBodies(a)[0]);
    assert.equal(accusedPatch.institution_contacts?.contact_details_unknown_declared, false);
  });

  it("changes a company's contacts without re-linking it", () => {
    const moved = {
      ...company,
      institution: { ...company.institution, addresses: [{ line1: "4 Beach Road" }] },
    };
    const patch = patchFor(moved, company);
    assert.equal("institution" in patch, false);
    assert.deepEqual(patch.institution_contacts?.addresses, [{ line1: "4 Beach Road" }]);
  });

  it("sends the institution only when the company itself changed", () => {
    const renamed = {
      ...company,
      institution: { ...company.institution, entity_name: "Kollam Traders LLP" },
    };
    assert.deepEqual(patchFor(renamed, company).institution, {
      entity_type: "LLP",
      entity_name: "Kollam Traders LLP",
    });
  });

  it("sends each contact list whole, and an emptied one as empty", () => {
    const c = complainant();
    const [before] = complainantBodies(c);
    c.email = "";
    const patch = patchFor(complainantBodies(c)[0], before);
    assert.deepEqual(patch.mobile_numbers, ["+919876543210"]);
    assert.deepEqual(patch.email_addresses, []);
    assert.equal(patch.addresses?.length, 1);
  });

  it("sends disability and the permanent address only when they changed", () => {
    const c = complainant();
    const [before] = complainantBodies(c);
    const unchanged = patchFor(before, before);
    assert.equal("disability_status" in unchanged, false);
    assert.equal("permanent_address" in unchanged, false);
    c.differentlyAbled = "no";
    const patch = patchFor(complainantBodies(c)[0], before);
    assert.equal(patch.disability_status, false);
    assert.equal("permanent_address" in patch, false);
  });

  it("sends name_at_filing as null when the party has no name yet, to clear it", () => {
    const [body] = complainantBodies(blankComplainant());
    assert.equal(patchFor(body).name_at_filing, null);
  });
});

/* ── saveParty ──────────────────────────────────────────────────────────────── */

type Call =
  | { op: "add"; role: PartyRole; body: PartyInput | WitnessInput }
  | { op: "update"; id: string; patch: ParticipantPatch }
  | { op: "remove"; id: string };

function fakeApi(failOn?: Call["op"]) {
  const calls: Call[] = [];
  let next = 0;
  return {
    calls,
    api: {
      async addParty(_caseId: string, role: PartyRole, body: PartyInput | WitnessInput) {
        calls.push({ op: "add", role, body });
        if (failOn === "add") throw new Error("refused");
        // A new institution is `i1`; one joined keeps its own id.
        const joined = "institution_id" in body ? body.institution_id : undefined;
        const institution = "institution" in body && body.institution ? "i1" : null;
        return { participantId: `p${++next}`, institutionId: joined ?? institution };
      },
      async updateParticipant(_caseId: string, id: string, patch: ParticipantPatch) {
        calls.push({ op: "update", id, patch });
        if (failOn === "update") throw new Error("refused");
      },
      async removeParticipant(_caseId: string, id: string) {
        calls.push({ op: "remove", id });
        if (failOn === "remove") throw new Error("refused");
      },
    },
  };
}

describe("the filer as complainant", () => {
  const litigant = {
    role: "LITIGANT" as const,
    name: "Asha Menon",
    mobile: "9876543210",
    email: "",
    barNumber: "",
  };

  it("is the litigant's own complainant, by their account's mobile", () => {
    const other = { ...complainant(), mobile: "9000000001" };
    const self = { ...complainant(), mobile: "+91 98765 43210" };
    assert.equal(selfComplainantId([other, self], litigant), self.id);
  });

  it("is nobody for an advocate, an institution or a different number", () => {
    const c = complainant();
    assert.equal(selfComplainantId([c], { ...litigant, role: "ADVOCATE" }), undefined);
    assert.equal(selfComplainantId([{ ...c, type: "institution" }], litigant), undefined);
    assert.equal(selfComplainantId([c], { ...litigant, mobile: "9111111111" }), undefined);
  });

  it("adds the filer as self, without a person, then writes what they typed to the case", async () => {
    const { api, calls } = fakeApi();
    const bodies = complainantBodies(complainant(), true);
    const result = await saveParty(api, "case-1", "complainants", bodies, {});
    assert.deepEqual(
      calls.map((x) => x.op),
      ["add", "update"],
    );
    const sent = JSON.parse(JSON.stringify((calls[0] as { body: PartyInput }).body));
    assert.equal(sent.self, true);
    assert.equal("person" in sent, false);
    const patch = (calls[1] as { patch: ParticipantPatch }).patch;
    assert.equal(patch.age_at_filing, 42);
    assert.equal(patch.gender_at_filing, "FEMALE");
    assert.deepEqual(result.caseParticipantIds, ["p1"]);
  });

  it("re-adds a complainant saved as a named person once they turn out to be the filer", async () => {
    const { api, calls } = fakeApi();
    const c = complainant();
    const saved = {
      caseParticipantIds: ["p9"],
      savedBodies: complainantBodies(c).map((b) => JSON.stringify(b)),
    };
    await saveParty(api, "case-1", "complainants", complainantBodies(c, true), saved);
    assert.deepEqual(
      calls.map((x) => x.op),
      ["remove", "add", "update"],
    );
  });
});

describe("saveParty", () => {
  it("adds a party that was never saved", async () => {
    const { api, calls } = fakeApi();
    const bodies = complainantBodies(complainant());
    const result = await saveParty(api, "case-1", "complainants", bodies, {});
    assert.deepEqual(result.caseParticipantIds, ["p1"]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].op, "add");
    assert.equal(partyChanged(bodies, result), false);
  });

  it("sends nothing for a party saved as it is", async () => {
    const { api, calls } = fakeApi();
    const bodies = complainantBodies(complainant());
    const saved = { caseParticipantIds: ["p9"], savedBodies: bodies.map((b) => JSON.stringify(b)) };
    const result = await saveParty(api, "case-1", "complainants", bodies, saved);
    assert.equal(calls.length, 0);
    assert.deepEqual(result.caseParticipantIds, ["p9"]);
  });

  it("patches the case's copy when only its details changed", async () => {
    const { api, calls } = fakeApi();
    const c = complainant();
    const saved = {
      caseParticipantIds: ["p9"],
      savedBodies: complainantBodies(c).map((b) => JSON.stringify(b)),
    };
    c.name = "Asha M. Menon";
    const result = await saveParty(api, "case-1", "complainants", complainantBodies(c), saved);
    assert.deepEqual(
      calls.map((x) => x.op),
      ["update"],
    );
    assert.equal((calls[0] as { patch: ParticipantPatch }).patch.name_at_filing, "Asha M. Menon");
    assert.deepEqual(result.caseParticipantIds, ["p9"]);
  });

  it("replaces the participant when an individual becomes an institution", async () => {
    const { api, calls } = fakeApi();
    const c = complainant();
    const saved = {
      caseParticipantIds: ["p9"],
      savedBodies: complainantBodies(c).map((b) => JSON.stringify(b)),
    };
    c.type = "institution";
    const result = await saveParty(api, "case-1", "complainants", complainantBodies(c), saved);
    assert.deepEqual(
      calls.map((x) => x.op),
      ["remove", "add"],
    );
    assert.deepEqual(result.caseParticipantIds, ["p1"]);
  });

  it("patches a changed email or disability answer, which now live on the case", async () => {
    const { api, calls } = fakeApi();
    const c = complainant();
    const saved = {
      caseParticipantIds: ["p9"],
      savedBodies: complainantBodies(c).map((b) => JSON.stringify(b)),
    };
    c.email = "asha.menon@example.com";
    c.differentlyAbled = "yes";
    await saveParty(api, "case-1", "complainants", complainantBodies(c), saved);
    assert.deepEqual(
      calls.map((x) => x.op),
      ["update"],
    );
    const { patch } = calls[0] as { patch: ParticipantPatch };
    assert.deepEqual(patch.email_addresses, ["asha.menon@example.com"]);
    assert.equal(patch.disability_status, true);
  });

  it("removes participants for people no longer summoned", async () => {
    const { api, calls } = fakeApi();
    const a = accused();
    a.type = "institution";
    a.reps = [
      { ...blankRepresentative(), name: "Ravi" },
      { ...blankRepresentative(), name: "Sunil" },
    ];
    const before = accusedBodies(a);
    const saved = {
      caseParticipantIds: ["p8", "p9"],
      savedBodies: before.map((b) => JSON.stringify(b)),
    };
    a.reps = a.reps.slice(0, 1);
    const result = await saveParty(api, "case-1", "accused", accusedBodies(a), saved);
    assert.deepEqual(calls, [{ op: "remove", id: "p9" }]);
    assert.deepEqual(result.caseParticipantIds, ["p8"]);
  });

  it("removing the second person summoned never relabels the third as them", async () => {
    const { api, calls } = fakeApi();
    const a = accused();
    a.type = "institution";
    a.entType = "partnership";
    a.reps = ["Ravi", "Sunil", "Anil"].map((name) => ({
      ...blankRepresentative(),
      name,
      designation: "Partner",
    }));
    const before = accusedBodies(a);
    const saved = {
      caseParticipantIds: ["p1", "p2", "p3"],
      savedBodies: before.map((b) => JSON.stringify(b)),
    };
    a.reps.splice(1, 1);
    const result = await saveParty(api, "case-1", "accused", accusedBodies(a), saved);
    // Sunil (p2) goes; Anil is never written over Sunil's participant.
    assert.ok(!calls.some((c) => c.op === "update" && c.id === "p2"));
    assert.ok(calls.some((c) => c.op === "remove" && c.id === "p2"));
    assert.equal(result.caseParticipantIds[0], "p1");
  });

  it("on failure, records only what is on the case, so a retry does not add twice", async () => {
    const { api } = fakeApi("add");
    const c = complainant();
    const saved = {
      caseParticipantIds: ["p9"],
      savedBodies: complainantBodies(c).map((b) => JSON.stringify(b)),
    };
    c.type = "institution";
    const result = await saveParty(api, "case-1", "complainants", complainantBodies(c), saved);
    assert.ok(result.error);
    // p9 was removed before the add failed, so it is no longer on record.
    assert.deepEqual(result.caseParticipantIds, []);
    assert.equal(partyChanged(complainantBodies(c), result), true);
  });

  it("on a failed patch, keeps the participant and its old body, so a retry patches again", async () => {
    const { api } = fakeApi("update");
    const c = complainant();
    const savedBodies = complainantBodies(c).map((b) => JSON.stringify(b));
    c.age = "43";
    const result = await saveParty(api, "case-1", "complainants", complainantBodies(c), {
      caseParticipantIds: ["p9"],
      savedBodies,
    });
    assert.ok(result.error);
    assert.deepEqual(result.caseParticipantIds, ["p9"]);
    assert.deepEqual(result.savedBodies, savedBodies);
  });
});

describe("PoA holder", () => {
  function withHolder() {
    const c = complainant();
    c.poa = "yes";
    c.poaHolder = {
      mobile: "9000000003",
      name: " Suresh Patel ",
      age: "60",
      res: { ...addr },
      permSame: "yes",
      perm: { ...addr },
    };
    return c;
  }

  type PoaCall =
    | { op: "add"; body: unknown }
    | { op: "update"; id: string; patch: ParticipantPatch }
    | { op: "revoke"; id: string };

  function poaApi() {
    const calls: PoaCall[] = [];
    let next = 0;
    return {
      calls,
      api: {
        async addPoaHolder(_caseId: string, body: unknown) {
          calls.push({ op: "add", body: JSON.parse(JSON.stringify(body)) });
          next += 1;
          return { participantId: `h${next}`, mandateIds: [`m${next}`] };
        },
        async updateParticipant(_caseId: string, id: string, patch: ParticipantPatch) {
          calls.push({ op: "update", id, patch });
        },
        async revokePoaMandate(_caseId: string, id: string) {
          calls.push({ op: "revoke", id });
        },
      },
    };
  }

  it("is sent only for a complainant who named one, and not when appearing in person", () => {
    assert.equal(poaHolderBody(complainant()), null);
    const c = withHolder();
    assert.deepEqual(poaHolderBody(c)?.person, { name: "Suresh Patel", age: 60 });
    assert.deepEqual(poaHolderBody(c)?.mobile_numbers, ["+919000000003"]);
    c.pip = "yes";
    assert.equal(poaHolderBody(c), null);
  });

  it("sends a different permanent address as its own field", () => {
    const c = withHolder();
    assert.equal(poaHolderBody(c)?.permanent_address, undefined);
    c.poaHolder.permSame = "no";
    c.poaHolder.perm = { ...addr, line1: "9 Hill Road" };
    const body = poaHolderBody(c);
    assert.equal(body?.permanent_address?.line1, "9 Hill Road");
    assert.deepEqual(body?.additional_details, {});
  });

  it("is sent with a part-filled address, leaving the empty fields out", () => {
    const c = withHolder();
    c.poaHolder.res = { ...addr, city: "" };
    const body = poaHolderBody(c);
    assert.ok(body);
    assert.equal(body.addresses?.[0].line1, "12 MG Road");
    assert.ok(!("city" in (body.addresses?.[0] ?? {})));
  });

  it("is added for the complainant's participant, after the complainant", async () => {
    const { api, calls } = poaApi();
    const result = await savePoaHolder(api, "case-1", poaHolderBody(withHolder()), "p1", undefined);
    assert.equal(calls.length, 1);
    const sent = (calls[0] as { body: { represented_participant_ids: string[] } }).body;
    assert.deepEqual(sent.represented_participant_ids, ["p1"]);
    assert.equal(result.saved?.participantId, "h1");
    assert.deepEqual(result.saved?.mandateIds, ["m1"]);
  });

  it("waits while its complainant is not on the case", async () => {
    const { api, calls } = poaApi();
    const result = await savePoaHolder(
      api,
      "case-1",
      poaHolderBody(withHolder()),
      undefined,
      undefined,
    );
    assert.equal(calls.length, 0);
    assert.equal(result.saved, undefined);
  });

  it("patches a holder whose details changed", async () => {
    const { api, calls } = poaApi();
    const c = withHolder();
    const first = await savePoaHolder(api, "case-1", poaHolderBody(c), "p1", undefined);
    c.poaHolder.age = "61";
    await savePoaHolder(api, "case-1", poaHolderBody(c), "p1", first.saved);
    assert.deepEqual(
      calls.map((x) => x.op),
      ["add", "update"],
    );
    const patch = (calls[1] as { patch: ParticipantPatch }).patch;
    assert.equal(patch.age_at_filing, 61);
    assert.equal("is_party_in_person" in patch, false);
    // Unchanged, so not sent: the backend refuses it for a person another account created.
    assert.equal("permanent_address" in patch, false);
    assert.deepEqual(patch.mobile_numbers, ["+919000000003"]);
  });

  it("revokes the mandate when the complainant no longer has a holder", async () => {
    const { api, calls } = poaApi();
    const c = withHolder();
    const first = await savePoaHolder(api, "case-1", poaHolderBody(c), "p1", undefined);
    c.poa = "no";
    const result = await savePoaHolder(api, "case-1", poaHolderBody(c), "p1", first.saved);
    assert.deepEqual(
      calls.map((x) => x.op),
      ["add", "revoke"],
    );
    assert.equal(result.saved, undefined);
  });

  it("is added again for a complainant who was added again", async () => {
    const { api, calls } = poaApi();
    const body = poaHolderBody(withHolder());
    const first = await savePoaHolder(api, "case-1", body, "p1", undefined);
    const result = await savePoaHolder(api, "case-1", body, "p2", first.saved);
    assert.deepEqual(
      calls.map((x) => x.op),
      ["add", "revoke", "add"],
    );
    assert.equal(result.saved?.forParticipantId, "p2");
  });

  it("PATCHes a holder added as self on the next save when the first PATCH failed", async () => {
    const calls: string[] = [];
    let failUpdate = true;
    const api = {
      async addPoaHolder() {
        calls.push("add");
        return { participantId: "h1", mandateIds: ["m1"] };
      },
      async updateParticipant() {
        calls.push("update");
        if (failUpdate) throw new Error("timeout");
      },
      async revokePoaMandate() {
        calls.push("revoke");
      },
    };
    const body = poaHolderBody(withHolder(), true);
    const first = await savePoaHolder(api, "case-1", body, "p1", undefined);
    assert.ok(first.error);
    assert.equal(first.saved?.participantId, "h1");

    failUpdate = false;
    calls.length = 0;
    const second = await savePoaHolder(api, "case-1", body, "p1", first.saved);
    assert.deepEqual(calls, ["update"]);
    assert.equal(second.saved?.body, JSON.stringify(body));
  });

  it("adds the filer as self, without a person, then writes what they typed", async () => {
    const { api, calls } = poaApi();
    await savePoaHolder(api, "case-1", poaHolderBody(withHolder(), true), "p1", undefined);
    assert.deepEqual(
      calls.map((x) => x.op),
      ["add", "update"],
    );
    const sent = (calls[0] as { body: Record<string, unknown> }).body;
    assert.equal(sent.self, true);
    assert.equal("person" in sent, false);
  });
});

describe("saveParty — matching by who, not by position", () => {
  function institutionAccused(names: string[]) {
    const a = accused();
    a.type = "institution";
    a.entType = "private-limited";
    a.reps = names.map((name) => ({ ...blankRepresentative(), name, designation: "Director" }));
    return a;
  }

  it("adds the company once, and joins everyone after the first to it", async () => {
    const { api, calls } = fakeApi();
    const result = await saveParty(
      api,
      "case-1",
      "accused",
      accusedBodies(institutionAccused(["A", "B"])),
      {},
    );
    const [first, second] = calls.map((x) => (x as { body: PartyInput }).body);
    assert.ok(first.institution);
    assert.equal(second.institution, undefined);
    assert.equal(second.institution_id, "i1");
    assert.equal(second.person?.name, "B");
    assert.equal(second.designation, "Director");
    assert.equal(result.institutionId, "i1");
  });

  it("joins a person newly summoned to the company already on the case", async () => {
    const { api, calls } = fakeApi();
    const before = accusedBodies(institutionAccused(["A"]));
    const saved = {
      caseParticipantIds: ["pA"],
      savedBodies: before.map((b) => JSON.stringify(b)),
      institutionId: "i9",
    };
    const bodies = accusedBodies(institutionAccused(["A", "B"]));
    await saveParty(api, "case-1", "accused", bodies, saved);
    assert.deepEqual(
      calls.map((x) => x.op),
      ["add"],
    );
    assert.equal((calls[0] as { body: PartyInput }).body.institution_id, "i9");
  });

  it("adds a new company when nobody summoned for the old one is left", async () => {
    const { api, calls } = fakeApi();
    const saved = { caseParticipantIds: [], savedBodies: [], institutionId: "i9" };
    const bodies = accusedBodies(institutionAccused(["A"]));
    await saveParty(api, "case-1", "accused", bodies, saved);
    assert.ok((calls[0] as { body: PartyInput }).body.institution);
  });

  it("sends a company's new details and contacts on one PATCH, for all its people", async () => {
    const { api, calls } = fakeApi();
    const before = accusedBodies(institutionAccused(["A", "B"]));
    const saved = {
      caseParticipantIds: ["pA", "pB"],
      savedBodies: before.map((b) => JSON.stringify(b)),
      institutionId: "i1",
    };
    const changed = institutionAccused(["A", "B"]);
    changed.name = "Ravi Kumar & Co";
    changed.contacts = [{ mobile: "0474 2233445", email: "" }];
    await saveParty(api, "case-1", "accused", accusedBodies(changed), saved);
    const [first, second] = calls.map((x) => (x as { patch: ParticipantPatch }).patch);
    assert.equal(first.institution?.entity_name, "Ravi Kumar & Co");
    assert.deepEqual(first.institution_contacts?.mobile_numbers, ["0474 2233445"]);
    assert.equal(second.institution, undefined);
    assert.equal(second.institution_contacts, undefined);
  });

  it("keeps the people still summoned when one before them is removed", async () => {
    const { api, calls } = fakeApi();
    const before = accusedBodies(institutionAccused(["A", "B", "C"]));
    const saved = {
      caseParticipantIds: ["pA", "pB", "pC"],
      savedBodies: before.map((b) => JSON.stringify(b)),
    };
    const result = await saveParty(
      api,
      "case-1",
      "accused",
      accusedBodies(institutionAccused(["A", "C"])),
      saved,
    );
    assert.deepEqual(calls, [{ op: "remove", id: "pB" }]);
    assert.deepEqual(result.caseParticipantIds, ["pA", "pC"]);
  });

  it("after a failed add, the next save touches only the one that failed", async () => {
    const before = accusedBodies(institutionAccused(["A", "B", "C"]));
    const saved = {
      caseParticipantIds: ["pA", "pB", "pC"],
      savedBodies: before.map((b) => JSON.stringify(b)),
    };
    // A different first person: told apart by name, so A comes off and D is added.
    const bodies = accusedBodies(institutionAccused(["D", "B", "C"]));

    const failing = fakeApi("add");
    const first = await saveParty(failing.api, "case-1", "accused", bodies, saved);
    assert.ok(first.error);
    assert.deepEqual(first.caseParticipantIds, ["pB", "pC"]);

    const { api, calls } = fakeApi();
    const second = await saveParty(api, "case-1", "accused", bodies, first);
    assert.deepEqual(
      calls.map((x) => x.op),
      ["add"],
    );
    assert.deepEqual(second.caseParticipantIds, ["p1", "pB", "pC"]);
  });

  it("keeps the filer added as self when the follow-up PATCH fails, and PATCHes on retry", async () => {
    const calls: string[] = [];
    let failUpdate = true;
    const api = {
      async addParty() {
        calls.push("add");
        return { participantId: "p1", institutionId: null };
      },
      async updateParticipant() {
        calls.push("update");
        if (failUpdate) throw new Error("timeout");
      },
      async removeParticipant() {
        calls.push("remove");
      },
    };
    const bodies = complainantBodies(complainant(), true);
    const first = await saveParty(api, "case-1", "complainants", bodies, {});
    assert.ok(first.error);
    assert.deepEqual(first.caseParticipantIds, ["p1"]);
    assert.equal(partyChanged(bodies, first), true);

    failUpdate = false;
    calls.length = 0;
    const second = await saveParty(api, "case-1", "complainants", bodies, first);
    assert.deepEqual(calls, ["update"]);
    assert.equal(second.error, undefined);
    assert.equal(partyChanged(bodies, second), false);
  });
});
