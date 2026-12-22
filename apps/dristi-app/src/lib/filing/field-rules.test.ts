import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ACCOUNT_NUMBER_MAX_DIGITS,
  digitsOnly,
  emailIssue,
  nameIssue,
  PIN_DIGITS,
  placeIssue,
  sendableEmail,
  streetIssue,
} from "./field-rules";

describe("digitsOnly", () => {
  it("drops everything but digits and stops at the length", () => {
    assert.equal(digitsOnly("68a-20#01", PIN_DIGITS), "682001");
    assert.equal(digitsOnly("6820019", PIN_DIGITS), "682001");
    assert.equal(digitsOnly("forty", 3), "");
  });

  it("caps a pasted account number at 18 digits", () => {
    const typed = "1234 5678-9012 3456 7890";
    assert.equal(digitsOnly(typed, ACCOUNT_NUMBER_MAX_DIGITS), "123456789012345678");
  });
});

describe("nameIssue", () => {
  it("takes letters of any script and . ' -", () => {
    assert.equal(nameIssue("Anita D'Souza-Rao Jr."), undefined);
    assert.equal(nameIssue("അനിത"), undefined);
    assert.equal(nameIssue("अनीता शर्मा"), undefined);
    assert.equal(nameIssue(""), undefined);
  });

  it("refuses digits and other symbols", () => {
    assert.equal(nameIssue("Anita 2"), "name");
    assert.equal(nameIssue("Anita@"), "name");
  });
});

describe("placeIssue", () => {
  it("takes letters and basic punctuation", () => {
    assert.equal(placeIssue("Thiruvananthapuram"), undefined);
    assert.equal(placeIssue("Navi Mumbai (West), Sector-17"), "place");
    assert.equal(placeIssue("Navi Mumbai (West)"), undefined);
  });

  it("refuses digits and symbols", () => {
    assert.equal(placeIssue("Kochi1"), "place");
    assert.equal(placeIssue("Kochi$"), "place");
  });
});

describe("streetIssue", () => {
  it("takes letters, digits and address punctuation", () => {
    assert.equal(streetIssue("#12/3, MG Road - Near St. Mary's (Opp. Bank) & Co"), undefined);
  });

  it("refuses other symbols", () => {
    assert.equal(streetIssue("12 MG Road @ home"), "street");
    assert.equal(streetIssue("12 MG Road; $"), "street");
  });
});

describe("emailIssue and sendableEmail", () => {
  it("passes an empty or well-formed email", () => {
    assert.equal(emailIssue(""), undefined);
    assert.equal(emailIssue(" anita@example.com "), undefined);
    assert.equal(sendableEmail(" anita@example.com "), "anita@example.com");
  });

  it("flags a malformed one and leaves it out of a save", () => {
    assert.equal(emailIssue("anita@example"), "email");
    assert.equal(emailIssue("anita example.com"), "email");
    assert.equal(sendableEmail("anita@example"), undefined);
    assert.equal(sendableEmail(""), undefined);
  });
});
