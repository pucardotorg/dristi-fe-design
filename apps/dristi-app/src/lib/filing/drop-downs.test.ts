import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DROP_DOWN_NAMES, toDropDownEntries } from "./data/cases-api";
import {
  builtInDropDowns,
  builtInEntries,
  complainantEntityTypes,
  dropDownOptions,
} from "./drop-downs";
import { RETURN_REASONS } from "./options";

describe("dropDownOptions", () => {
  it("takes the backend's order and labels, and keeps the form's own values", () => {
    const options = dropDownOptions("returnReason", [
      { code: "ACCOUNT_CLOSED", label: "Account closed by the drawer" },
      { code: "FUNDS_INSUFFICIENT", label: "Funds insufficient" },
    ]);
    assert.deepEqual(options, [
      { value: "account-closed", label: "Account closed by the drawer" },
      { value: "funds-insufficient", label: "Funds insufficient" },
    ]);
  });

  it("leaves out a code the form has no value for", () => {
    const options = dropDownOptions("paymentStatus", [
      { code: "PART_PAYMENT", label: "Part payment" },
      { code: "SOMETHING_NEW", label: "Something new" },
    ]);
    assert.deepEqual(
      options.map((o) => o.value),
      ["part"],
    );
  });

  it("keeps the form's own options when the backend lists none it knows", () => {
    assert.equal(dropDownOptions("returnReason"), RETURN_REASONS);
    assert.equal(dropDownOptions("returnReason", []), RETURN_REASONS);
    assert.equal(
      dropDownOptions("returnReason", [{ code: "UNKNOWN", label: "Unknown" }]),
      RETURN_REASONS,
    );
  });

  it("asks a complainant every entity type but 'Other entity'", () => {
    const values = complainantEntityTypes(dropDownOptions("entityType")).map((o) => o.value);
    assert.ok(!values.includes("other"));
    assert.ok(values.includes("llp"));
  });
});

describe("the form's own lists in the backend's codes", () => {
  it("maps every option of every drop-down, so none is lost on the way back", () => {
    const lists = builtInDropDowns(DROP_DOWN_NAMES);
    for (const name of DROP_DOWN_NAMES) {
      const entries = lists[name] ?? [];
      assert.ok(entries.length > 0, name);
      assert.deepEqual(
        dropDownOptions(name, entries).map((o) => o.value),
        dropDownOptions(name).map((o) => o.value),
        name,
      );
    }
    assert.equal(builtInEntries("modeOfService")[0].code, "REGISTERED_POST");
  });
});

describe("toDropDownEntries", () => {
  it("reads a {code: label} entry in its order", () => {
    assert.deepEqual(
      toDropDownEntries({
        value_type: "json",
        config_value: '{"SPEED_POST": " Speed post ", "COURIER": "Courier"}',
      }),
      [
        { code: "SPEED_POST", label: "Speed post" },
        { code: "COURIER", label: "Courier" },
      ],
    );
  });

  it("reads nothing from an entry that is not a {code: label} object", () => {
    assert.equal(toDropDownEntries({ value_type: "string", config_value: "{}" }), null);
    assert.equal(toDropDownEntries({ value_type: "json", config_value: "not json" }), null);
    assert.equal(toDropDownEntries({ value_type: "json", config_value: '["A"]' }), null);
    assert.equal(toDropDownEntries({ value_type: "json", config_value: '{"A": ""}' }), null);
    assert.equal(toDropDownEntries(null), null);
  });
});
