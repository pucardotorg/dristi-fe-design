import assert from "node:assert/strict";
import { test } from "node:test";

import { policeStationsFor as courtSide } from "../employee/case-people";
import { districtCodeOf, stationNames } from "./data/cases-api";
import { policeStationsFor, policeStationsNear } from "./options";
import { distinctStations, stationLabel } from "./use-police-stations";

test("Panchkula is offered only to a Punjab and Haryana court", () => {
  for (const court of ["punjab-haryana"] as const) {
    assert.ok(policeStationsFor(court).includes("Panchkula Police Station"), court);
    assert.ok(courtSide(court).includes("Panchkula"), court);
  }
  for (const court of ["kerala", "gujarat"] as const) {
    assert.ok(!policeStationsFor(court).includes("Panchkula Police Station"), court);
    assert.ok(!courtSide(court).includes("Panchkula"), court);
  }
});

test("the sandbox suggests stations only once the pincode is complete", () => {
  assert.deepEqual(policeStationsNear(""), []);
  assert.deepEqual(policeStationsNear("6910"), []);
  assert.ok(policeStationsNear("691 001").length > 0);
});

test("the sandbox adds Panchkula only for an address in Panchkula", () => {
  assert.ok(policeStationsNear("134109").includes("Panchkula Police Station"));
  assert.ok(!policeStationsNear("691001").includes("Panchkula Police Station"));
});

test("a pincode's district is the district in its ancestor chain", () => {
  assert.equal(
    districtCodeOf([
      { code: "IN_KL", location_type: "state" },
      { code: "IN_KL_TSR", location_type: "district" },
    ]),
    "IN_KL_TSR",
  );
  assert.equal(districtCodeOf([{ code: "IN_KL", location_type: "state" }]), null);
  assert.equal(districtCodeOf(null), null);
});

test("station names are trimmed, without blanks or repeats, in order", () => {
  assert.deepEqual(
    stationNames([{ name: " B " }, { name: "A" }, { name: "B" }, { name: "" }, {}]),
    ["A", "B"],
  );
});

test("a station is shown with 'Police Station', added once", () => {
  assert.equal(stationLabel("SECTOR 17"), "SECTOR 17 Police Station");
  assert.equal(stationLabel(" Manimajra "), "Manimajra Police Station");
  assert.equal(stationLabel("Town East Police Station"), "Town East Police Station");
  assert.equal(stationLabel("CHANDIMANDIR POLICE STATION"), "CHANDIMANDIR POLICE STATION");
});

test("the stations offered keep the backend's names, so a pick saves the bare name", () => {
  assert.deepEqual(distinctStations([" SECTOR 17 ", "", "Manimajra", "SECTOR 17"]), [
    "SECTOR 17",
    "Manimajra",
  ]);
});
